-- HA-3.04 timing: one session = one first call (discarded) + EXPLAIN (ANALYZE, BUFFERS)
-- of the second call with the same arguments. Planner settings as on prod (read 2026-12-09:
-- work_mem 2184kB, jit off, random_page_cost 1.1, effective_cache_size 49152 × 8kB) — the
-- local default jit = on adds compile time to some plans that prod never pays.
-- Run against the LOCAL stack only, e.g.:
--   psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -v args="NULL, NULL, false, NULL, NULL, NULL, NULL, '{}'::jsonb, 'name_asc', 1" -f tests/shop/perf/measure.sql
\set QUIET on
SET work_mem = '2184kB';
SET jit = off;
SET random_page_cost = 1.1;
SET effective_cache_size = '384MB';
\o /dev/null
SELECT public.shop_listing(:args);
\o
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT public.shop_listing(:args);
