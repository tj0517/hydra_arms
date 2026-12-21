-- 022_pickup_only_sections.sql (HA-3.09)
--
-- Checkout refuses courier delivery for products in Hydra sections 01/02 through
-- hydra_section() (016), but shop_products.pickup_only (019) was GENERATED from the
-- product's own flags, so the listing and its delivery filter showed a 01/02 product
-- without flags as shippable. A generated column cannot read shop_categories, so the
-- column becomes a plain one maintained by triggers. Column, values and the index
-- idx_shop_products_active_pickup stay.
--
-- 1. product_pickup_only(type, licence, delivery, age, category) → boolean: the rule in
--    one place — the flag rules of 019 OR hydra_section(category) IN ('01', '02').
--    hydra_section() is reused, not copied; it never returns NULL into the result.
-- 2. shop_products: DROP EXPRESSION, NOT NULL, BEFORE INSERT OR UPDATE OF <the inputs and
--    pickup_only itself> trigger. A value written by hand is overruled. Stock and price
--    updates do not fire it.
-- 3. shop_categories: AFTER INSERT / UPDATE / DELETE statement triggers. They collect the
--    categories whose name or parent really changed, walk down to every descendant and
--    correct only the products whose value differs. The nightly sync upserts every
--    category: with nothing changed the function returns before it touches shop_products.
--    parent_id has no foreign key, so a removed or late-added parent is handled the same way.
-- 4. Backfill of the rows whose value differs from the rule.
-- 5. shop_listing(): each item gets 'pickup_only'. Nothing else differs from 021.
--
-- Concurrency: a product write takes a shared advisory lock, a real category change the
-- exclusive one, both until commit. Otherwise a product saved while a rename is still
-- uncommitted would keep the value of the old name. The shared lock is taken by a
-- statement trigger, before any row lock, so the two cannot deadlock.
--
-- Run the whole file at once (SQL Editor: one Run = one transaction).
--
-- Rights: SECURITY INVOKER everywhere. Only service_role and the owner write these tables
-- (RLS has no write policy for anon/authenticated) and both may execute hydra_section().
-- EXECUTE is revoked from PUBLIC, anon and authenticated.
-- checkout_create_order and the checkout route keep their own refusal, unchanged.
--
-- Rollback (manual): re-run section 2 of 021_shop_variant_groups.sql (shop_listing), then
--   DROP TRIGGER shop_categories_pickup_only_ins ON public.shop_categories;
--   DROP TRIGGER shop_categories_pickup_only_upd ON public.shop_categories;
--   DROP TRIGGER shop_categories_pickup_only_del ON public.shop_categories;
--   DROP TRIGGER shop_products_pickup_only_lock ON public.shop_products;
--   DROP TRIGGER shop_products_pickup_only ON public.shop_products;
--   DROP FUNCTION public.shop_categories_refresh_pickup_only();
--   DROP FUNCTION public.shop_products_set_pickup_only();
--   DROP FUNCTION public.product_pickup_only(public.product_type, boolean, boolean, integer, bigint);
--   ALTER TABLE public.shop_products DROP COLUMN pickup_only;   -- drops its index too
--   ALTER TABLE public.shop_products ADD COLUMN pickup_only boolean GENERATED ALWAYS AS (
--     product_type <> 'standard' OR requires_license OR NOT delivery_allowed OR age_min >= 18) STORED;
--   CREATE INDEX idx_shop_products_active_pickup ON public.shop_products (is_active, pickup_only);
--   No data is lost: the column is derived. Roll the app back first (it selects the column).

-- ── 1. the rule ─────────────────────────────────────────────────────────────
CREATE FUNCTION public.product_pickup_only(
  p_product_type     public.product_type,
  p_requires_license boolean,
  p_delivery_allowed boolean,
  p_age_min          integer,
  p_category_id      bigint
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT p_product_type <> 'standard'
      OR p_requires_license
      OR NOT p_delivery_allowed
      OR p_age_min >= 18
      OR COALESCE(public.hydra_section(p_category_id) IN ('01', '02'), false);
$$;

REVOKE ALL ON FUNCTION public.product_pickup_only(public.product_type, boolean, boolean, integer, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.product_pickup_only(public.product_type, boolean, boolean, integer, bigint) FROM anon;
REVOKE ALL ON FUNCTION public.product_pickup_only(public.product_type, boolean, boolean, integer, bigint) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.product_pickup_only(public.product_type, boolean, boolean, integer, bigint) TO service_role;

-- ── 2. shop_products ────────────────────────────────────────────────────────
ALTER TABLE public.shop_products ALTER COLUMN pickup_only DROP EXPRESSION;
ALTER TABLE public.shop_products ALTER COLUMN pickup_only SET NOT NULL;

COMMENT ON COLUMN public.shop_products.pickup_only IS
  'HA-3.09: personal pickup only — product_pickup_only(): any flag rule of mustPickup() (src/lib/shop/cartAnalysis.ts) or Hydra section 01/02 of the category. Maintained by triggers on shop_products and shop_categories; a value written by hand is overruled.';

CREATE FUNCTION public.shop_products_set_pickup_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF TG_LEVEL = 'STATEMENT' THEN
    -- waits for an uncommitted category change; the row trigger then sees its result
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('shop_products.pickup_only', 0));
    RETURN NULL;
  END IF;
  NEW.pickup_only := public.product_pickup_only(
    NEW.product_type, NEW.requires_license, NEW.delivery_allowed, NEW.age_min, NEW.category_id);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.shop_products_set_pickup_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shop_products_set_pickup_only() FROM anon;
REVOKE ALL ON FUNCTION public.shop_products_set_pickup_only() FROM authenticated;

CREATE TRIGGER shop_products_pickup_only_lock
  BEFORE INSERT OR UPDATE OF product_type, requires_license, delivery_allowed, age_min, category_id, pickup_only
  ON public.shop_products
  FOR EACH STATEMENT EXECUTE FUNCTION public.shop_products_set_pickup_only();
CREATE TRIGGER shop_products_pickup_only
  BEFORE INSERT OR UPDATE OF product_type, requires_license, delivery_allowed, age_min, category_id, pickup_only
  ON public.shop_products
  FOR EACH ROW EXECUTE FUNCTION public.shop_products_set_pickup_only();

-- ── 3. shop_categories ──────────────────────────────────────────────────────
CREATE FUNCTION public.shop_categories_refresh_pickup_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_changed bigint[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(n.id) INTO v_changed FROM new_rows n;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(o.id) INTO v_changed FROM old_rows o;
  ELSE
    -- FULL JOIN: a changed id counts as one category removed and one added
    SELECT array_agg(COALESCE(n.id, o.id)) INTO v_changed
      FROM old_rows o
      FULL JOIN new_rows n ON n.id = o.id
     WHERE (o.id, o.name, o.parent_id) IS DISTINCT FROM (n.id, n.name, n.parent_id);
  END IF;

  IF v_changed IS NULL THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('shop_products.pickup_only', 0));

  WITH RECURSIVE subtree AS (
    SELECT unnest(v_changed) AS id
    UNION                                  -- not UNION ALL: ends on a cycle
    SELECT c.id
      FROM public.shop_categories c
      JOIN subtree s ON c.parent_id = s.id
  )
  UPDATE public.shop_products p
     SET pickup_only = NOT p.pickup_only   -- it differs from the rule, so this is the rule's value
   WHERE p.category_id IN (SELECT s.id FROM subtree s)
     AND p.pickup_only IS DISTINCT FROM public.product_pickup_only(
           p.product_type, p.requires_license, p.delivery_allowed, p.age_min, p.category_id);

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.shop_categories_refresh_pickup_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shop_categories_refresh_pickup_only() FROM anon;
REVOKE ALL ON FUNCTION public.shop_categories_refresh_pickup_only() FROM authenticated;

-- Transition tables allow neither a column list nor more than one event per trigger.
CREATE TRIGGER shop_categories_pickup_only_ins
  AFTER INSERT ON public.shop_categories
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.shop_categories_refresh_pickup_only();
CREATE TRIGGER shop_categories_pickup_only_upd
  AFTER UPDATE ON public.shop_categories
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.shop_categories_refresh_pickup_only();
CREATE TRIGGER shop_categories_pickup_only_del
  AFTER DELETE ON public.shop_categories
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.shop_categories_refresh_pickup_only();

-- ── 4. backfill ─────────────────────────────────────────────────────────────
UPDATE public.shop_products p
   SET pickup_only = NOT p.pickup_only     -- it differs from the rule, so this is the rule's value
 WHERE p.pickup_only IS DISTINCT FROM public.product_pickup_only(
         p.product_type, p.requires_license, p.delivery_allowed, p.age_min, p.category_id);

-- ── 5. shop_listing: 021 + 'pickup_only' on each item ───────────────────────
CREATE OR REPLACE FUNCTION public.shop_listing(
  p_category_ids bigint[],
  p_q            text,
  p_in_stock     boolean,
  p_min          numeric,
  p_max          numeric,
  p_brand        text,
  p_delivery     text,
  p_specs        jsonb,
  p_sort         text,
  p_page         integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  c_page_size CONSTANT integer := 24;
  v_cats      bigint[] := CASE WHEN cardinality(p_category_ids) > 0 THEN p_category_ids END;
  v_q         text     := NULLIF(btrim(p_q), '');
  v_like      text;
  v_name_pat  text;
  v_sku_pat   text;
  v_in_stock  boolean  := COALESCE(p_in_stock, false);
  v_brand     text     := NULLIF(p_brand, '');
  v_delivery  text     := CASE WHEN p_delivery IN ('wysylka', 'odbior') THEN p_delivery END;
  v_specs     jsonb;
  v_sort      text     := CASE WHEN p_sort IN ('name_asc', 'name_desc', 'price_asc', 'price_desc', 'newest')
                               THEN p_sort ELSE 'name_asc' END;
  v_page      integer  := GREATEST(COALESCE(p_page, 1), 1);
  v_offset    bigint;
  v_result    jsonb;
BEGIN
  v_offset := (v_page - 1)::bigint * c_page_size;

  IF v_q IS NOT NULL THEN
    -- Literal "contains", like today's String.includes(): escape LIKE metacharacters.
    v_like     := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
    v_name_pat := '%' || f_unaccent(v_like) || '%';
    v_sku_pat  := '%' || v_like || '%';
  END IF;

  SELECT COALESCE(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
    INTO v_specs
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_specs) = 'object' THEN p_specs ELSE '{}'::jsonb END) s
   WHERE jsonb_typeof(s.value) = 'array'
     AND jsonb_array_length(s.value) > 0;

  WITH reserved AS (
    SELECT oi.product_id, SUM(oi.quantity) AS qty
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE o.status = 'paid'
       AND o.baselinker_order_id IS NULL
     GROUP BY oi.product_id
  ),
  -- Every filter except brand and specs; those two are flags so that each counter
  -- can leave out its own filter (decision B). Narrow on purpose: only the columns
  -- that filter, sort and count — the wide card columns are read for the page only.
  base AS (
    SELECT p.id, p.name, p.price, p.brand, p.variant_group AS grp,
           GREATEST(0, p.stock - COALESCE(r.qty, 0))::integer AS stock,
           (v_brand IS NULL OR p.brand = v_brand) AS brand_ok,
           NOT EXISTS (
             SELECT 1
               FROM jsonb_each(v_specs) s
              WHERE NOT EXISTS (
                SELECT 1
                  FROM jsonb_array_elements_text(s.value) v(val)
                 WHERE v.val = p.features ->> s.key
              )
           ) AS specs_ok
      FROM shop_products p
      LEFT JOIN reserved r ON r.product_id = p.id
     WHERE p.is_active
       AND (v_cats IS NULL OR p.category_id = ANY (v_cats))
       AND (v_q IS NULL OR f_unaccent(p.name) ILIKE v_name_pat OR p.sku ILIKE v_sku_pat)
       AND (NOT v_in_stock OR p.stock - COALESCE(r.qty, 0) > 0)
       AND (p_min IS NULL OR p.price >= p_min)
       AND (p_max IS NULL OR p.price <= p_max)
       AND (v_delivery IS NULL OR p.pickup_only = (v_delivery = 'odbior'))
  ),
  -- 021: groups only — one row per variant group among the filtered members. The
  -- representative is the first member in (available first, cheapest, lowest id) order.
  -- Ungrouped products never pass through here (no sort or hash over them).
  groups AS (
    SELECT (array_agg(b.id    ORDER BY b.stock > 0 DESC, b.price ASC NULLS LAST, b.id))[1] AS rep_id,
           (array_agg(b.name  ORDER BY b.stock > 0 DESC, b.price ASC NULLS LAST, b.id))[1] AS name,
           (array_agg(b.stock ORDER BY b.stock > 0 DESC, b.price ASC NULLS LAST, b.id))[1] AS rep_stock,
           min(b.price) AS price_from, max(b.price) AS price_to,
           sum(b.stock)::integer AS stock_total, count(*)::integer AS variant_count,
           max(b.id) AS newest_id
      FROM base b
     WHERE b.brand_ok AND b.specs_ok AND b.grp IS NOT NULL
     GROUP BY b.grp COLLATE "C"
  ),
  -- Cards = ungrouped products as before + one row per group. Each branch takes its own
  -- top (offset + page size) in the page order, so only those rows are merged and sorted
  -- again — the ungrouped products go straight from base into a top-N sort, as in 020.
  -- p_sort is a whitelist: exactly one of the k_* keys is non-NULL, the card id breaks ties.
  page_rows AS (
    SELECT c.*
      FROM ((SELECT b.id, b.stock, b.price AS price_from, b.price AS price_to,
                    b.stock AS stock_total, 1 AS variant_count,
                   (CASE WHEN v_sort = 'name_asc'   THEN b.name END) COLLATE "pl-x-icu" AS k_name_asc,
                   (CASE WHEN v_sort = 'name_desc'  THEN b.name END) COLLATE "pl-x-icu" AS k_name_desc,
                   CASE WHEN v_sort = 'price_asc'  THEN b.price END AS k_price_asc,
                   CASE WHEN v_sort = 'price_desc' THEN b.price END AS k_price_desc,
                   CASE WHEN v_sort = 'newest'     THEN b.id END AS k_newest
               FROM base b
              WHERE b.brand_ok AND b.specs_ok AND b.grp IS NULL
              ORDER BY k_name_asc ASC, k_name_desc DESC, k_price_asc ASC NULLS LAST,
                      k_price_desc DESC NULLS LAST, k_newest DESC, b.id
              LIMIT c_page_size + v_offset)
            UNION ALL
            (SELECT g.rep_id, g.rep_stock, g.price_from, g.price_to, g.stock_total, g.variant_count,
                   (CASE WHEN v_sort = 'name_asc'   THEN g.name END) COLLATE "pl-x-icu" AS k_name_asc,
                   (CASE WHEN v_sort = 'name_desc'  THEN g.name END) COLLATE "pl-x-icu" AS k_name_desc,
                   CASE WHEN v_sort = 'price_asc'  THEN g.price_from END AS k_price_asc,
                   CASE WHEN v_sort = 'price_desc' THEN g.price_from END AS k_price_desc,
                   CASE WHEN v_sort = 'newest'     THEN g.newest_id END AS k_newest
               FROM groups g
              ORDER BY k_name_asc ASC, k_name_desc DESC, k_price_asc ASC NULLS LAST,
                      k_price_desc DESC NULLS LAST, k_newest DESC, g.rep_id
              LIMIT c_page_size + v_offset)) c
     ORDER BY c.k_name_asc ASC, c.k_name_desc DESC, c.k_price_asc ASC NULLS LAST,
              c.k_price_desc DESC NULLS LAST, c.k_newest DESC, c.id
     LIMIT c_page_size OFFSET v_offset
  ),
  -- features are re-read by id instead of being carried through base.
  -- 021: counted in cards — one hash pass over (key, value, grp): an ungrouped product's
  -- row (grp NULL) counts its products as in 020, each group counts once.
  spec_values AS (
    SELECT x.key, x.value, sum(CASE WHEN x.grp IS NULL THEN x.n ELSE 1 END)::bigint AS n
      FROM (SELECT e.key, e.value, b.grp, count(*) AS n
              FROM base b
              JOIN shop_products p ON p.id = b.id
             CROSS JOIN LATERAL jsonb_each_text(
                     CASE WHEN jsonb_typeof(p.features) = 'object' THEN p.features ELSE '{}'::jsonb END
                   ) e
             WHERE b.brand_ok
               AND e.value IS NOT NULL
             GROUP BY e.key, e.value, b.grp) x
     GROUP BY x.key, x.value
  )
  SELECT jsonb_build_object(
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', pr.id, 'sku', p.sku, 'ean', p.ean, 'name', p.name,
               'short_description', p.short_description, 'features', p.features,
               'brand', p.brand, 'price', p.price, 'price_compare', p.price_compare,
               'tax_rate', p.tax_rate, 'stock', pr.stock, 'weight', p.weight,
               'dimensions', p.dimensions, 'category_id', p.category_id, 'images', p.images,
               'product_type', p.product_type, 'source_warehouse', p.source_warehouse,
               'is_active', p.is_active, 'age_min', p.age_min,
               'requires_license', p.requires_license, 'license_category', p.license_category,
               'delivery_allowed', p.delivery_allowed, 'slug', p.slug,
               'is_featured', p.is_featured, 'badge', p.badge,
               'availability_status', p.availability_status, 'shipping_class', p.shipping_class,
               'meta_title', p.meta_title, 'meta_description', p.meta_description,
               'updated_at', p.updated_at,
               'variant_group', p.variant_group, 'variant_label', p.variant_label,
               'pickup_only', p.pickup_only,
               'price_from', pr.price_from, 'price_to', pr.price_to,
               'stock_total', pr.stock_total, 'variant_count', pr.variant_count)
             ORDER BY pr.k_name_asc ASC, pr.k_name_desc DESC, pr.k_price_asc ASC NULLS LAST,
                      pr.k_price_desc DESC NULLS LAST, pr.k_newest DESC, pr.id)
        FROM page_rows pr
        JOIN shop_products p ON p.id = pr.id
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM base WHERE brand_ok AND specs_ok AND grp IS NULL)
             + (SELECT count(*) FROM groups),
    'brands', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('brand', b.brand, 'count', b.n)
                       ORDER BY b.brand COLLATE "pl-x-icu", b.brand)
        FROM (SELECT x.brand, sum(CASE WHEN x.grp IS NULL THEN x.n ELSE 1 END)::bigint AS n
                FROM (SELECT brand, grp, count(*) AS n
                        FROM base
                       WHERE specs_ok AND brand IS NOT NULL
                       GROUP BY brand, grp) x
               GROUP BY x.brand) b
    ), '[]'::jsonb),
    'specs', CASE WHEN v_cats IS NULL THEN '[]'::jsonb ELSE COALESCE((
      SELECT jsonb_agg(jsonb_build_object('key', k.key, 'values', k.vals)
                       ORDER BY k.key COLLATE "pl-x-icu", k.key)
        FROM (SELECT sv.key,
                     jsonb_agg(jsonb_build_object('val', sv.value, 'count', sv.n)
                               ORDER BY sv.value COLLATE "pl-x-icu", sv.value) AS vals
                FROM spec_values sv
               GROUP BY sv.key
              HAVING count(*) >= 2) k
    ), '[]'::jsonb) END,
    'page', v_page,
    'page_size', c_page_size
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.shop_listing(bigint[], text, boolean, numeric, numeric, text, text, jsonb, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shop_listing(bigint[], text, boolean, numeric, numeric, text, text, jsonb, text, integer) FROM anon;
REVOKE ALL ON FUNCTION public.shop_listing(bigint[], text, boolean, numeric, numeric, text, text, jsonb, text, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.shop_listing(bigint[], text, boolean, numeric, numeric, text, text, jsonb, text, integer) TO service_role;
