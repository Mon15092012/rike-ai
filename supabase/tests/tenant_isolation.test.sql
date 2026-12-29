-- Run with `npx supabase test db` or paste into the Supabase SQL Editor.
-- Every fixture is inside this transaction and rolled back at the end.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(22);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'tenant-a-rls@example.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'tenant-b-rls@example.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'tenant-c-rls@example.invalid', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

-- The signup trigger provisions personal tenants; replace those disposable
-- fixtures with the two explicit tenants used in this isolation test.
delete from public.tenant_memberships
where user_id in ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002');
delete from public.tenants
where created_by in ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003');

insert into public.tenants (id, name, created_by) values
  ('a1000000-0000-4000-8000-000000000001', 'RLS test tenant A', 'a0000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000002', 'RLS test tenant B', 'b0000000-0000-4000-8000-000000000002');
insert into public.tenant_memberships (tenant_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'owner'),
  ('b1000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'owner'),
  ('a1000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000003', 'member');
insert into public.conversations (tenant_id, id, created_by, title) values
  ('a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Tenant A private chat'),
  ('b1000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002', 'Tenant B private chat');
insert into public.messages (tenant_id, id, conversation_id, sequence_no, role, content) values
  ('a1000000-0000-4000-8000-000000000001', 'a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 1, 'user', 'Tenant A secret test body'),
  ('b1000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000002', 1, 'user', 'Tenant B secret test body');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-000000000001', true);
select extensions.is((select count(*)::integer from public.tenants), 1, 'tenant A sees only its tenant');
select extensions.is((select count(*)::integer from public.conversations), 1, 'tenant A sees only its conversation');
select extensions.is((select count(*)::integer from public.messages), 1, 'tenant A sees only its message');

select set_config('request.jwt.claim.sub', 'b0000000-0000-4000-8000-000000000002', true);
select extensions.is((select count(*)::integer from public.tenants), 1, 'tenant B sees only its tenant');
select extensions.is((select count(*)::integer from public.conversations), 1, 'tenant B sees only its conversation');
select extensions.is((select count(*)::integer from public.messages), 1, 'tenant B sees only its message');

select set_config('request.jwt.claim.sub', 'c0000000-0000-4000-8000-000000000003', true);
select extensions.is((select count(*)::integer from public.tenants), 1, 'tenant C sees its shared tenant');
select extensions.is((select count(*)::integer from public.conversations), 0, 'tenant member cannot read another owner conversation');
select extensions.is((select count(*)::integer from public.messages), 0, 'tenant member cannot read another owner messages or feedback');
reset role;

select extensions.is(
  public.save_conversation_snapshot(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001', 'Snapshot test', now(), null,
    '[{"id":"a5000000-0000-4000-8000-000000000001","role":"user","content":"before","createdAt":"2026-12-27T10:00:00Z","status":"complete"},{"id":"a5000000-0000-4000-8000-000000000002","role":"assistant","content":"reply","createdAt":"2026-12-27T10:00:01Z","status":"complete"}]'::jsonb
  ), 1::integer, 'first durable snapshot creates revision one'
);
select extensions.is(
  public.save_conversation_snapshot(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001', 'Snapshot test', now(), null,
    '[{"id":"a5000000-0000-4000-8000-000000000001","role":"user","content":"before","createdAt":"2026-12-27T10:00:00Z","status":"complete"},{"id":"a5000000-0000-4000-8000-000000000002","role":"assistant","content":"reply","createdAt":"2026-12-27T10:00:01Z","status":"complete"}]'::jsonb
  ), 1::integer, 'replayed snapshot returns the original revision'
);
select extensions.is(
  public.save_conversation_snapshot(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001', 'Snapshot test', now(), 1,
    '[{"id":"a5000000-0000-4000-8000-000000000001","role":"user","content":"edited","createdAt":"2026-12-27T10:00:00Z","status":"complete"}]'::jsonb
  ), 2::integer, 'new snapshot advances revision'
);
select extensions.is(
  (select count(*)::integer from public.messages where tenant_id = 'a1000000-0000-4000-8000-000000000001' and conversation_id = 'a4000000-0000-4000-8000-000000000001' and is_active),
  1, 'only current messages appear in active history'
);
select extensions.is(
  (select count(*)::integer from public.messages where tenant_id = 'a1000000-0000-4000-8000-000000000001' and conversation_id = 'a4000000-0000-4000-8000-000000000001'),
  2, 'older message versions remain recoverable'
);
select extensions.throws_ok(
  $$select public.save_conversation_snapshot(
    'b1000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001', 'Cross tenant', now(), null, '[]'::jsonb
  )$$,
  '42501', 'tenant_access_denied', 'snapshot RPC rejects a non-member tenant'
);
select extensions.is(
  (select count(*)::integer from public.search_conversations(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'edited', 'all', null, null, 100
  )), 1, 'search finds active message text for its owner'
);
select extensions.is(
  (select count(*)::integer from public.search_conversations(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'Tenant B private chat', 'all', null, null, 100
  )), 0, 'search does not leak another owner conversation'
);
select extensions.throws_ok(
  $$select public.search_conversations(
    'b1000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001',
    'Tenant B private chat', 'all', null, null, 100
  )$$,
  '42501', 'tenant_access_denied', 'search rejects a tenant the user does not belong to'
);
update public.conversations set archived_at = now()
where tenant_id = 'a1000000-0000-4000-8000-000000000001'
  and id = 'a4000000-0000-4000-8000-000000000001';
select extensions.is(
  (select count(*)::integer from public.search_conversations(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'edited', 'active', null, null, 100
  )), 0, 'active filter excludes archived conversation'
);
select extensions.is(
  (select count(*)::integer from public.search_conversations(
    'a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
    'edited', 'archived', null, null, 100
  )), 1, 'archived filter returns archived conversation'
);
select extensions.ok(to_regclass('public.conversations_title_trgm_idx') is not null, 'title search trigram index exists');
select extensions.ok(to_regclass('public.messages_active_content_trgm_idx') is not null, 'active message search trigram index exists');
select * from extensions.finish();
rollback;
