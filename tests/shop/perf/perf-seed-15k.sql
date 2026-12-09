-- HA-3.04 timing seed, 15k variant (local stack only, after perf-seed.sql + perf-groups.sql,
-- needs migration 021): 8 870 more active products (ids 405001..413870) so the catalogue has
-- 15 000 active (1 130 seed + 5 000 + 8 870), 3 750 of them (25%) in variant groups:
-- ids 405001..407250 = 750 more size triples, the rest plain. Same width and spread as
-- perf-seed.sql (17 leaf categories, 40 brands, 3 features, 3 images, ~600-char description).
INSERT INTO shop_products
  (id, inventory_id, sku, ean, name, description,
   price, tax_rate, stock, weight,
   category_id, product_type, is_active, source_warehouse,
   age_min, requires_license, delivery_allowed, brand, features, images,
   variant_group, variant_label)
SELECT 405000 + i, 35743, 'PERF15-' || lpad(i::text, 5, '0'), NULL,
       CASE WHEN i <= 2250
            THEN 'Perf spodnie ' || lpad(((i - 1) / 3)::text, 4, '0') || ' — ' || (ARRAY['S', 'M', 'L'])[1 + (i - 1) % 3]
            ELSE 'Perf akcesorium ' || lpad(i::text, 5, '0') END,
       repeat('Opis produktu testowego do pomiaru listingu. ', 13),
       CASE WHEN i <= 2250 THEN (40 + ((i - 1) / 3) % 500 + ((i - 1) % 3) * 10)
            ELSE (3 + i % 2500) END::numeric(10, 2),
       23,
       CASE WHEN i % 7 = 0 THEN 0 ELSE 1 + i % 30 END,
       0.30,
       (ARRAY[1002, 1003, 2002, 2003, 2005, 3005, 3006, 4002, 4003, 6002, 6003, 7004, 7005, 9002, 9003, 10002, 11003])
         [1 + (CASE WHEN i <= 2250 THEN (i - 1) / 3 ELSE i END) % 17],
       'standard', TRUE, 'own', 0, FALSE, TRUE,
       'Perf Marka ' || lpad(((CASE WHEN i <= 2250 THEN (i - 1) / 3 ELSE i END) % 40)::text, 2, '0'),
       jsonb_build_object(
         'Kolor', (ARRAY['Czarny', 'Olive', 'Coyote', 'Multicam', 'Szary'])[1 + i % 5],
         'Materiał', (ARRAY['Cordura', 'Ripstop', 'Softshell', 'Nylon'])[1 + i % 4],
         'Waga', ((1 + i % 9) * 100)::text || ' g'),
       jsonb_build_object(
         '1', 'https://example.invalid/perf15/' || i || '/1.jpg',
         '2', 'https://example.invalid/perf15/' || i || '/2.jpg',
         '3', 'https://example.invalid/perf15/' || i || '/3.jpg'),
       CASE WHEN i <= 2250 THEN 'perf15-' || lpad(((i - 1) / 3)::text, 4, '0') END,
       CASE WHEN i <= 2250 THEN (ARRAY['S', 'M', 'L'])[1 + (i - 1) % 3] END
  FROM generate_series(1, 8870) AS g(i);

ANALYZE shop_products;
