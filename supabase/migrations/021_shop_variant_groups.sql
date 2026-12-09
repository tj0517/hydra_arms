-- 021_shop_variant_groups.sql (HA-3.04)
--
-- Variant groups in the shop (diff approved by tj 2026-12-09):
--
-- 1. shop_products.variant_group / variant_label — the BL extra fields „Grupa wariantów” /
--    „Wariant”, written by the shop sync (src/lib/shop/shopSync.ts). NULL when the env IDs
--    are unset, the product has no group, or the sync ungrouped a mixed group (permit /
--    pickup_only / 18+ / section 01/02 — the safeguard lives in the sync only, tj D2 A).
--    Partial index for the group page (/sklep/grupa/<key>) and the counters.
-- 2. shop_listing(): one card per variant group among the products that pass the filters.
--    Card = the group's representative (cheapest available: net stock > 0 first, then
--    price, then id) + price_from (min), price_to (max), stock_total (sum of net stock),
--    variant_count — all over the group's filtered members. A product without a group is
--    its own card exactly as before (price_from = price_to = price, variant_count 1).
--    total, brands and specs count cards (tj 2026-10-26). Sorting: representative name,
--    price_from (asc and desc), newest = max(id) of the card; tiebreaker = representative
--    id. Ungrouped rows pass straight through; only grouped rows are aggregated.
-- 3. shop_tree(): category counts count cards (a group counts once per category).
--
-- Unchanged: function signatures, argument normalisation, filters, sort whitelist,
-- SECURITY DEFINER, search_path, RLS, pickup_only, the 019 indexes. The 33 item keys of
-- 020 keep their meaning ('stock' = the representative's own net stock); six keys are
-- added. CREATE OR REPLACE keeps the grants; REVOKE/GRANT repeated (016/019/020 pattern).
--
-- Rollback (manual): re-run 020_shop_listing_narrow.sql and section 5 of 019 (shop_tree),
-- then
--   DROP INDEX public.idx_shop_products_variant_group;
--   ALTER TABLE public.shop_products DROP COLUMN variant_label, DROP COLUMN variant_group;

-- ── 1. columns ──────────────────────────────────────────────────────────────
ALTER TABLE public.shop_products
  ADD COLUMN variant_group text,
  ADD COLUMN variant_label text;

COMMENT ON COLUMN public.shop_products.variant_group IS
  'HA-3.04: BL extra field „Grupa wariantów” (BASELINKER_EXTRA_FIELD_VARIANT_GROUP). Same value = one listing card. NULL = no group, env IDs unset, or a mixed group (permit / pickup_only / 18+ / section 01/02) ungrouped by the sync.';
COMMENT ON COLUMN public.shop_products.variant_label IS
  'HA-3.04: BL extra field „Wariant” (BASELINKER_EXTRA_FIELD_VARIANT_LABEL) — the label in the variant picker.';

CREATE INDEX idx_shop_products_variant_group
  ON public.shop_products (variant_group)
  WHERE variant_group IS NOT NULL;

-- ── 2. shop_listing ─────────────────────────────────────────────────────────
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

-- ── 3. shop_tree ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.shop_tree()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT jsonb_build_object(
    'categories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', c.id, 'name', c.name, 'parent_id', c.parent_id, 'count', COALESCE(n.cnt, 0))
             ORDER BY c.name COLLATE "pl-x-icu", c.id)
        FROM shop_categories c
        LEFT JOIN (SELECT x.category_id,
                          sum(CASE WHEN x.variant_group IS NULL THEN x.n ELSE 1 END)::bigint AS cnt
                     FROM (SELECT category_id, variant_group, count(*) AS n
                             FROM shop_products
                            WHERE is_active AND category_id IS NOT NULL
                            GROUP BY category_id, variant_group) x
                    GROUP BY x.category_id) n ON n.category_id = c.id
    ), '[]'::jsonb),
    'price', (SELECT jsonb_build_object('min', min(price), 'max', max(price))
                FROM shop_products
               WHERE is_active AND price > 0)
  );
$$;

REVOKE ALL ON FUNCTION public.shop_tree() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.shop_tree() FROM anon;
REVOKE ALL ON FUNCTION public.shop_tree() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.shop_tree() TO service_role;
