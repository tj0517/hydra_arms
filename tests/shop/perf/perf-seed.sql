-- HA-3.04 timing seed (local stack only, never prod). Loaded on top of supabase/seed.sql
-- by tests/shop/perf/measure.sh; not part of db:reset, so no Playwright test sees it.
--
-- 5 000 active products (ids 400001..405000) in the 17 leaf categories of the seed,
-- 40 brands, 3 feature keys, 3 image URLs and a ~600-character description each, so
-- rows are about as wide as on prod. With the seed: ~6 100 active (prod: 5 083).
-- Ids 400001..401500 are written as size triples (name "… — S/M/L", same category,
-- brand, base price + 0/10/20 zł); perf-groups.sql turns them into 500 variant groups
-- after migration 021. Before 021 the same rows are plain products — same data, same
-- timing scenarios, only the grouping differs.
INSERT INTO shop_products
  (id, inventory_id, sku, ean, name, description,
   price, tax_rate, stock, weight,
   category_id, product_type, is_active, source_warehouse,
   age_min, requires_license, delivery_allowed, brand, features, images)
SELECT 400000 + i, 35743, 'PERF-' || lpad(i::text, 5, '0'), NULL,
       CASE WHEN i <= 1500
            THEN 'Perf kurtka ' || lpad(((i - 1) / 3)::text, 4, '0') || ' — ' || (ARRAY['S', 'M', 'L'])[1 + (i - 1) % 3]
            ELSE 'Perf produkt taktyczny ' || lpad(i::text, 5, '0') END,
       repeat('Opis produktu testowego do pomiaru listingu. ', 13),
       CASE WHEN i <= 1500 THEN (50 + ((i - 1) / 3) % 400 + ((i - 1) % 3) * 10)
            ELSE (5 + i % 2000) END::numeric(10, 2),
       23,
       CASE WHEN i % 7 = 0 THEN 0 ELSE 1 + i % 30 END,
       0.30,
       (ARRAY[1002, 1003, 2002, 2003, 2005, 3005, 3006, 4002, 4003, 6002, 6003, 7004, 7005, 9002, 9003, 10002, 11003])
         [1 + (CASE WHEN i <= 1500 THEN (i - 1) / 3 ELSE i END) % 17],
       'standard', TRUE, 'own', 0, FALSE, TRUE,
       'Perf Marka ' || lpad(((CASE WHEN i <= 1500 THEN (i - 1) / 3 ELSE i END) % 40)::text, 2, '0'),
       jsonb_build_object(
         'Kolor', (ARRAY['Czarny', 'Olive', 'Coyote', 'Multicam', 'Szary'])[1 + i % 5],
         'Materiał', (ARRAY['Cordura', 'Ripstop', 'Softshell', 'Nylon'])[1 + i % 4],
         'Waga', ((1 + i % 9) * 100)::text || ' g'),
       jsonb_build_object(
         '1', 'https://example.invalid/perf/' || i || '/1.jpg',
         '2', 'https://example.invalid/perf/' || i || '/2.jpg',
         '3', 'https://example.invalid/perf/' || i || '/3.jpg')
  FROM generate_series(1, 5000) AS g(i);

ANALYZE shop_products;
