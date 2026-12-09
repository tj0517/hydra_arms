-- HA-3.04 timing: one session = one first call (discarded) + EXPLAIN (ANALYZE, BUFFERS)
-- of the second call with the same arguments. work_mem as on prod (2184kB, HA-2.34).
-- Run against the LOCAL stack only, e.g.:
--   psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -v args="NULL, NULL, false, NULL, NULL, NULL, NULL, '{}'::jsonb, 'name_asc', 1" -f tests/shop/perf/measure.sql
\set QUIET on
SET work_mem = '2184kB';
\o /dev/null
SELECT public.shop_listing(:args);
\o
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT public.shop_listing(:args);
