-- HA-3.04 timing seed, light variant (local stack only): after perf-groups.sql, keep only
-- the first 100 groups (300 products, ~5% of active) grouped — to show how the cost of
-- grouping scales with the share of grouped products. Re-run perf-groups.sql to go back.
UPDATE shop_products
   SET variant_group = NULL, variant_label = NULL
 WHERE id BETWEEN 400301 AND 401500;

ANALYZE shop_products;
