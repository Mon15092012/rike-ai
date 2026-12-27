-- Measurement query for the linked or local Supabase SQL editor. It reports
-- PostgreSQL's actual timing and buffers for an owner-scoped no-hit search;
-- there is deliberately no fabricated latency threshold or sample dataset.
explain (analyze, buffers, format text)
select result.*
from (
  select tenant_id, user_id
  from public.tenant_memberships
  order by tenant_id, user_id
  limit 1
) member
cross join lateral public.search_conversations(
  member.tenant_id,
  member.user_id,
  'rike-search-performance-no-match-2026-12-27',
  'active',
  null,
  null,
  20
) result;
