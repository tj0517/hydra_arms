-- 024_reservations.sql (HA-3.17)
--
-- Licensed goods (requires_license) are a free reservation; the contract and the payment take
-- place in the shop in Kraków (Regulamin § 3.3, tj 2026-12-17 and 2026-12-21).
--
-- 1. orders: new status 'reservation' and the column is_reservation. The column stays true after
--    the pickup ('delivered') or a cancellation, so screens can still tell what the order was.
--    orders_reservation_check: a reservation can only be reserved, collected or cancelled — never
--    pending_payment, paid or shipped, whatever code tries to write it.
--    p24_register_attempt, p24_claim_for_verify and mark_order_paid need no change: all three
--    accept only 'pending_payment'.
-- 2. shop_reserved_stock: the ONE rule for stock taken by orders, read by checkout_create_order,
--    shop_listing and the product page:
--      - paid, not yet in BaseLinker (as before);
--      - reservation, also after it went to BaseLinker, until staff cancel or hand it over: BL
--        reports reservations apart from stock, so the synced stock may still count the item;
--      - collected reservation, until the product was synced after the pickup (the shop reads BL
--        stock once a night). 10 minutes = the longest sync run (300 s) with a margin.
-- 3. checkout_create_order (018): decides the status from requires_license itself, reads the view,
--    locks the product rows. Same signature, so the code live before this task keeps working.
-- 4. shop_listing (023): the reserved CTE reads the view. Nothing else differs.
--
-- Run the whole file at once (SQL Editor: one Run = one transaction).
--
-- Rollback (manual), only while no order has is_reservation: re-run checkout_create_order from
-- 018 and shop_listing from 023, then drop the view, orders_reservation_check and the column and
-- restore orders_status_check from 010.

-- ── 1. orders ───────────────────────────────────────────────────────────────
ALTER TABLE public.orders
  ADD COLUMN is_reservation BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.orders
  DROP CONSTRAINT orders_status_check,
  ADD CONSTRAINT orders_status_check
    CHECK (status IN ('pending_payment', 'reservation', 'paid', 'shipped', 'delivered', 'cancelled')),
  ADD CONSTRAINT orders_reservation_check
    CHECK (CASE WHEN is_reservation
                THEN status IN ('reservation', 'delivered', 'cancelled')
                ELSE status <> 'reservation' END);

COMMENT ON COLUMN public.orders.is_reservation IS
  'Free reservation of licensed goods, set by checkout_create_order from requires_license (HA-3.17). Never paid online.';

-- ── 2. Stock taken by orders ────────────────────────────────────────────────
CREATE VIEW public.shop_reserved_stock WITH (security_invoker = true) AS
SELECT oi.product_id, SUM(oi.quantity)::integer AS qty
  FROM public.orders o
  JOIN public.order_items oi ON oi.order_id = o.id
  JOIN public.shop_products p ON p.id = oi.product_id
 WHERE (o.status = 'paid' AND o.baselinker_order_id IS NULL)
    OR o.status = 'reservation'
    OR (o.is_reservation AND o.status = 'delivered'
        AND (p.synced_at IS NULL OR p.synced_at < o.updated_at + INTERVAL '10 minutes'))
 GROUP BY oi.product_id;

REVOKE ALL ON public.shop_reserved_stock FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.shop_reserved_stock TO service_role;

-- ── 3. checkout_create_order ────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.checkout_create_order(
  p_session_id        TEXT,
  p_user_id           UUID,
  p_shipping          JSONB,
  p_fulfillment_route TEXT,
  p_items             JSONB,
  p_pickup_confirmed  BOOLEAN DEFAULT FALSE,
  p_shipping_method   TEXT    DEFAULT NULL,
  p_shipping_price    NUMERIC DEFAULT NULL,
  p_free_threshold    NUMERIC DEFAULT NULL,
  p_delivery_point    JSONB   DEFAULT NULL
)
RETURNS TABLE (order_id UUID, order_total NUMERIC, order_shipping_cost NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item     RECORD;
  v_product  shop_products%ROWTYPE;
  v_order_id UUID;
  v_total    NUMERIC(10,2) := 0;
  v_reserved INT;
  v_shipping NUMERIC(10,2);
  v_point_id TEXT;
  v_licensed BOOLEAN := FALSE;
BEGIN
  -- Customer must confirm that age/permits are checked on site (HA-2.06).
  IF p_fulfillment_route = 'pickup' AND p_pickup_confirmed IS NOT TRUE THEN
    RAISE EXCEPTION 'PICKUP_CONFIRMATION_REQUIRED';
  END IF;

  -- Delivery method (HA-2.02): allow-list, must match the route, parcel methods need a price list.
  IF p_shipping_method IS NULL
     OR p_shipping_method NOT IN ('dhl', 'dpd', 'inpost_courier', 'inpost_locker', 'pickup') THEN
    RAISE EXCEPTION 'INVALID_SHIPPING_METHOD';
  END IF;
  IF (p_fulfillment_route = 'pickup') IS DISTINCT FROM (p_shipping_method = 'pickup') THEN
    RAISE EXCEPTION 'SHIPPING_METHOD_ROUTE_MISMATCH';
  END IF;
  IF p_shipping_method <> 'pickup'
     AND (p_shipping_price IS NULL OR p_shipping_price <= 0
          OR p_free_threshold IS NULL OR p_free_threshold <= 0) THEN
    RAISE EXCEPTION 'SHIPPING_PRICE_MISSING';
  END IF;
  IF p_shipping_method = 'inpost_locker' THEN
    v_point_id := upper(btrim(p_delivery_point->>'id'));
    IF v_point_id IS NULL OR v_point_id !~ '^[A-Z]{3}[0-9]{2,4}[A-Z]{0,3}$' THEN
      RAISE EXCEPTION 'DELIVERY_POINT_REQUIRED';
    END IF;
  END IF;

  -- 024: one checkout at a time per product, so two customers cannot both reserve the last item
  -- (a reservation holds stock at once). Ordered by id: two carts cannot deadlock.
  PERFORM 1
     FROM shop_products
    WHERE id IN (SELECT (i->>'product_id')::BIGINT FROM jsonb_array_elements(p_items) AS i)
    ORDER BY id
      FOR NO KEY UPDATE;

  FOR v_item IN
    SELECT (i->>'product_id')::BIGINT AS product_id,
           (i->>'quantity')::INT      AS quantity
    FROM jsonb_array_elements(p_items) AS i
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'INVALID_QUANTITY:%', v_item.product_id;
    END IF;

    -- Taken by other orders: the one rule in shop_reserved_stock (024).
    SELECT COALESCE(SUM(r.qty), 0)
      INTO v_reserved
      FROM shop_reserved_stock r
     WHERE r.product_id = v_item.product_id;

    SELECT * INTO v_product
      FROM shop_products
     WHERE id = v_item.product_id
       AND is_active = TRUE;

    -- Pickup-only rule, independent of the route's own check (defence in depth).
    -- Only ever adds conditions to 010's flag rule; product_type stays authoritative.
    IF FOUND
       AND p_fulfillment_route IS DISTINCT FROM 'pickup'
       AND (
            v_product.product_type <> 'standard'
         OR v_product.requires_license
         OR NOT v_product.delivery_allowed
         OR v_product.age_min >= 18
         OR public.hydra_section(v_product.category_id) IN ('01', '02')
       )
    THEN
      RAISE EXCEPTION 'PICKUP_ONLY:%', v_item.product_id;
    END IF;

    IF NOT FOUND OR (v_product.stock - v_reserved) < v_item.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_item.product_id;
    END IF;

    -- 024: one licensed product makes the whole order a reservation (Regulamin § 3.3).
    v_licensed := v_licensed OR v_product.requires_license;

    v_total := v_total + COALESCE(v_product.price, 0) * v_item.quantity;
  END LOOP;

  -- Cost from the goods subtotal summed above, never from the client: free at/above the threshold.
  v_shipping := CASE
    WHEN p_shipping_method = 'pickup' THEN 0
    WHEN ROUND(v_total, 2) >= p_free_threshold THEN 0
    ELSE ROUND(p_shipping_price, 2)
  END;

  INSERT INTO orders (
    session_id, user_id, status, is_reservation, shipping_address, total, fulfillment_route, pickup_confirmed_at,
    shipping_method, shipping_cost,
    delivery_point_id, delivery_point_name, delivery_point_address, delivery_point_postcode, delivery_point_city
  )
  VALUES (
    p_session_id, p_user_id,
    CASE WHEN v_licensed THEN 'reservation' ELSE 'pending_payment' END, v_licensed,
    p_shipping, ROUND(v_total, 2) + v_shipping, p_fulfillment_route,
    CASE WHEN p_fulfillment_route = 'pickup' THEN now() END,
    p_shipping_method, v_shipping,
    v_point_id,
    CASE WHEN v_point_id IS NOT NULL THEN left(nullif(btrim(p_delivery_point->>'name'), ''), 100) END,
    CASE WHEN v_point_id IS NOT NULL THEN left(nullif(btrim(p_delivery_point->>'address'), ''), 100) END,
    CASE WHEN v_point_id IS NOT NULL THEN left(nullif(btrim(p_delivery_point->>'postcode'), ''), 100) END,
    CASE WHEN v_point_id IS NOT NULL THEN left(nullif(btrim(p_delivery_point->>'city'), ''), 100) END
  )
  RETURNING id INTO v_order_id;

  INSERT INTO order_items (order_id, product_id, quantity, unit_price, product_snapshot)
  SELECT v_order_id,
         (i->>'product_id')::BIGINT,
         (i->>'quantity')::INT,
         COALESCE(p.price, 0),
         jsonb_build_object(
           'id',       p.id,
           'name',     p.name,
           'sku',      p.sku,
           'ean',      p.ean,
           'tax_rate', p.tax_rate,
           'images',   p.images
         )
  FROM jsonb_array_elements(p_items) AS i
  JOIN shop_products p ON p.id = (i->>'product_id')::BIGINT;

  RETURN QUERY SELECT v_order_id, ROUND(v_total, 2) + v_shipping, v_shipping;
END;
$$;

REVOKE ALL ON FUNCTION public.checkout_create_order(TEXT, UUID, JSONB, TEXT, JSONB, BOOLEAN, TEXT, NUMERIC, NUMERIC, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.checkout_create_order(TEXT, UUID, JSONB, TEXT, JSONB, BOOLEAN, TEXT, NUMERIC, NUMERIC, JSONB) FROM anon;
REVOKE ALL ON FUNCTION public.checkout_create_order(TEXT, UUID, JSONB, TEXT, JSONB, BOOLEAN, TEXT, NUMERIC, NUMERIC, JSONB) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.checkout_create_order(TEXT, UUID, JSONB, TEXT, JSONB, BOOLEAN, TEXT, NUMERIC, NUMERIC, JSONB) TO service_role;

-- ── 4. shop_listing ─────────────────────────────────────────────────────────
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
  -- 023: the phrase as words (≤ 10, distinct, case-insensitive), one LIKE pattern per word.
  v_name_pats text[];
  v_sku_pats  text[];
  -- 023: supplier parameters (xml-integration/bl-match-key.ts) never offered as filters —
  -- the same list as HIDDEN_FEATURE_KEYS in src/lib/shop/publicFeatures.ts, lower case.
  c_hidden_specs CONSTANT text[] := ARRAY['sku kolba', 'sku sharg', 'sku spechurt', 'źródło opisu'];
  v_in_stock  boolean  := COALESCE(p_in_stock, false);
  v_brand     text     := NULLIF(p_brand, '');
  v_delivery  text     := CASE WHEN p_delivery IN ('wysylka', 'odbior') THEN p_delivery END;
  v_specs     jsonb;
  v_sort      text     := CASE WHEN p_sort IN ('name_asc', 'name_desc', 'price_asc', 'price_desc', 'newest', 'relevance')
                               THEN p_sort ELSE 'name_asc' END;
  v_page      integer  := GREATEST(COALESCE(p_page, 1), 1);
  v_offset    bigint;
  v_result    jsonb;
BEGIN
  v_offset := (v_page - 1)::bigint * c_page_size;

  IF v_q IS NOT NULL THEN
    -- 023: each word is a literal "contains" (LIKE metacharacters escaped, as in 019–022);
    -- a product matches on ANY word. Name: accent- and case-insensitive; SKU: case-insensitive.
    SELECT array_agg('%' || f_unaccent(w.esc) || '%' ORDER BY w.pos),
           array_agg('%' || w.esc || '%' ORDER BY w.pos)
      INTO v_name_pats, v_sku_pats
      FROM (SELECT replace(replace(replace(d.word, '\', '\\'), '%', '\%'), '_', '\_') AS esc, d.pos
              FROM (SELECT DISTINCT ON (lower(t.word)) t.word, t.pos
                      FROM regexp_split_to_table(v_q, '\s+') WITH ORDINALITY AS t(word, pos)
                     WHERE t.word <> ''
                     ORDER BY lower(t.word), t.pos) d
             ORDER BY d.pos
             LIMIT 10) w;
  END IF;
  -- 023: relevance only means something with two or more words; with one word every card
  -- matches it once, and without a phrase it is today's default — both are name A–Z.
  IF v_sort = 'relevance' AND COALESCE(cardinality(v_name_pats), 0) < 2 THEN
    v_sort := 'name_asc';
  END IF;

  SELECT COALESCE(jsonb_object_agg(s.key, s.value), '{}'::jsonb)
    INTO v_specs
    FROM jsonb_each(CASE WHEN jsonb_typeof(p_specs) = 'object' THEN p_specs ELSE '{}'::jsonb END) s
   WHERE jsonb_typeof(s.value) = 'array'
     AND jsonb_array_length(s.value) > 0
     AND lower(btrim(s.key)) <> ALL (c_hidden_specs);

  WITH reserved AS (
    SELECT r.product_id, r.qty FROM shop_reserved_stock r
  ),
  -- Every filter except brand and specs; those two are flags so that each counter
  -- can leave out its own filter (decision B). Narrow on purpose: only the columns
  -- that filter, sort and count — the wide card columns are read for the page only.
  base AS (
    SELECT p.id, p.name, p.price, p.brand, p.variant_group AS grp,
           GREATEST(0, p.stock - COALESCE(r.qty, 0))::integer AS stock,
           -- 023: matched words, only for the relevance order (≥ 2 words). The name is
           -- unaccented once per row (OFFSET 0 keeps the planner from copying the call into
           -- every term); a word past the end is NULL, so its term is 0 and folds away.
           CASE WHEN v_sort = 'relevance' THEN
             (SELECT (CASE WHEN x.u ILIKE v_name_pats[1]  OR p.sku ILIKE v_sku_pats[1]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[2]  OR p.sku ILIKE v_sku_pats[2]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[3]  OR p.sku ILIKE v_sku_pats[3]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[4]  OR p.sku ILIKE v_sku_pats[4]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[5]  OR p.sku ILIKE v_sku_pats[5]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[6]  OR p.sku ILIKE v_sku_pats[6]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[7]  OR p.sku ILIKE v_sku_pats[7]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[8]  OR p.sku ILIKE v_sku_pats[8]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[9]  OR p.sku ILIKE v_sku_pats[9]  THEN 1 ELSE 0 END) +
                     (CASE WHEN x.u ILIKE v_name_pats[10] OR p.sku ILIKE v_sku_pats[10] THEN 1 ELSE 0 END)
                FROM (SELECT f_unaccent(p.name) AS u OFFSET 0) x)
           END AS hits,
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
       AND (v_q IS NULL OR f_unaccent(p.name) ILIKE ANY (v_name_pats) OR p.sku ILIKE ANY (v_sku_pats))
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
           max(b.id) AS newest_id,
           max(b.hits) AS hits
      FROM base b
     WHERE b.brand_ok AND b.specs_ok AND b.grp IS NOT NULL
     GROUP BY b.grp COLLATE "C"
  ),
  -- Cards = ungrouped products as before + one row per group. Each branch takes its own
  -- top (offset + page size) in the page order, so only those rows are merged and sorted
  -- again — the ungrouped products go straight from base into a top-N sort, as in 020.
  -- p_sort is a whitelist: exactly one of the k_* keys is non-NULL, the card id breaks ties.
  -- 023: 'relevance' sets two — k_rel (matched words) first, then k_name_asc (today's default).
  page_rows AS (
    SELECT c.*
      FROM ((SELECT b.id, b.stock, b.price AS price_from, b.price AS price_to,
                    b.stock AS stock_total, 1 AS variant_count,
                   CASE WHEN v_sort = 'relevance'  THEN b.hits END AS k_rel,
                   (CASE WHEN v_sort IN ('name_asc', 'relevance') THEN b.name END) COLLATE "pl-x-icu" AS k_name_asc,
                   (CASE WHEN v_sort = 'name_desc'  THEN b.name END) COLLATE "pl-x-icu" AS k_name_desc,
                   CASE WHEN v_sort = 'price_asc'  THEN b.price END AS k_price_asc,
                   CASE WHEN v_sort = 'price_desc' THEN b.price END AS k_price_desc,
                   CASE WHEN v_sort = 'newest'     THEN b.id END AS k_newest
               FROM base b
              WHERE b.brand_ok AND b.specs_ok AND b.grp IS NULL
              ORDER BY k_rel DESC NULLS LAST, k_name_asc ASC, k_name_desc DESC, k_price_asc ASC NULLS LAST,
                      k_price_desc DESC NULLS LAST, k_newest DESC, b.id
              LIMIT c_page_size + v_offset)
            UNION ALL
            (SELECT g.rep_id, g.rep_stock, g.price_from, g.price_to, g.stock_total, g.variant_count,
                   CASE WHEN v_sort = 'relevance'  THEN g.hits END AS k_rel,
                   (CASE WHEN v_sort IN ('name_asc', 'relevance') THEN g.name END) COLLATE "pl-x-icu" AS k_name_asc,
                   (CASE WHEN v_sort = 'name_desc'  THEN g.name END) COLLATE "pl-x-icu" AS k_name_desc,
                   CASE WHEN v_sort = 'price_asc'  THEN g.price_from END AS k_price_asc,
                   CASE WHEN v_sort = 'price_desc' THEN g.price_from END AS k_price_desc,
                   CASE WHEN v_sort = 'newest'     THEN g.newest_id END AS k_newest
               FROM groups g
              ORDER BY k_rel DESC NULLS LAST, k_name_asc ASC, k_name_desc DESC, k_price_asc ASC NULLS LAST,
                      k_price_desc DESC NULLS LAST, k_newest DESC, g.rep_id
              LIMIT c_page_size + v_offset)) c
     ORDER BY c.k_rel DESC NULLS LAST, c.k_name_asc ASC, c.k_name_desc DESC, c.k_price_asc ASC NULLS LAST,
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
               AND lower(btrim(e.key)) <> ALL (c_hidden_specs)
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
             ORDER BY pr.k_rel DESC NULLS LAST, pr.k_name_asc ASC, pr.k_name_desc DESC, pr.k_price_asc ASC NULLS LAST,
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
