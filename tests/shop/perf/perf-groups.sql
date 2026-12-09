-- HA-3.04 timing seed, part 2 (after migration 021, local stack only): the 1 500 size
-- triples of perf-seed.sql become 500 variant groups. Everything else stays identical to
-- the "before" measurement on main.
UPDATE shop_products
   SET variant_group = 'perf-' || lpad(((id - 400001) / 3)::text, 4, '0'),
       variant_label = (ARRAY['S', 'M', 'L'])[1 + (id - 400001) % 3]
 WHERE id BETWEEN 400001 AND 401500;

ANALYZE shop_products;
