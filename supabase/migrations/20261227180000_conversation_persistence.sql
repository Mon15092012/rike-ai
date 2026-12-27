-- Durable chat ownership and atomic snapshot persistence. Expand-only; older
-- message versions are retained but hidden from the active history.
create extension if not exists pgcrypto with schema extensions;

alter table public.conversations
  add column if not exists revision integer not null default 0,
  add column if not exists last_snapshot_hash text;
alter table public.messages
  add column if not exists feedback text check (feedback is null or feedback in ('up', 'down')),
  add column if not exists is_active boolean not null default true;
create index if not exists messages_active_conversation_order_idx
  on public.messages (tenant_id, conversation_id, sequence_no) where is_active;

-- Provision one personal workspace for accounts without an existing tenant.
-- Existing memberships and conversation rows are preserved.
create or replace function public.provision_personal_tenant_for_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  personal_tenant_id uuid;
begin
  if exists (select 1 from public.tenant_memberships where user_id = new.id) then
    return new;
  end if;

  insert into public.tenants (name, created_by)
  values ('Personal workspace', new.id)
  returning id into personal_tenant_id;

  insert into public.tenant_memberships (tenant_id, user_id, role)
  values (personal_tenant_id, new.id, 'owner');
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgname = 'provision_personal_tenant_after_signup'
      and tgrelid = 'auth.users'::regclass and not tgisinternal
  ) then
    create trigger provision_personal_tenant_after_signup
    after insert on auth.users
    for each row execute function public.provision_personal_tenant_for_user();
  end if;
end;
$$;

do $$
declare
  account record;
  personal_tenant_id uuid;
begin
  for account in
    select u.id from auth.users u
    where not exists (
      select 1 from public.tenant_memberships tm where tm.user_id = u.id
    )
  loop
    insert into public.tenants (name, created_by)
    values ('Personal workspace', account.id)
    returning id into personal_tenant_id;
    insert into public.tenant_memberships (tenant_id, user_id, role)
    values (personal_tenant_id, account.id, 'owner');
  end loop;
end;
$$;

-- The trusted server passes an Auth-verified user and tenant. This function
-- validates membership and conversation ownership, then replaces the complete
-- message snapshot in a single transaction. A revision and content fingerprint
-- make retries idempotent and reject writes from stale sessions.
-- Remove the earlier bigint overload if this migration is reapplied after an
-- interrupted/manual rollout; the API contract uses integer revisions.
drop function if exists public.save_conversation_snapshot(uuid, uuid, uuid, text, timestamptz, bigint, jsonb);

create or replace function public.save_conversation_snapshot(
  p_tenant_id uuid,
  p_user_id uuid,
  p_conversation_id uuid,
  p_title text,
  p_created_at timestamptz,
  p_expected_revision integer,
  p_messages jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_revision integer;
  current_hash text;
  next_revision integer;
  snapshot_hash text;
  message_row jsonb;
  message_index bigint;
  model_id uuid;
begin
  if not exists (
    select 1 from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id and tm.user_id = p_user_id
  ) then
    raise exception using errcode = '42501', message = 'tenant_access_denied';
  end if;
  if p_title is null or char_length(p_title) not between 1 and 500
     or p_messages is null or jsonb_typeof(p_messages) <> 'array'
     or jsonb_array_length(p_messages) > 5000 then
    raise exception using errcode = '22023', message = 'invalid_conversation_snapshot';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_messages) as rows(item)
    where jsonb_typeof(item) <> 'object'
      or item->>'role' not in ('user', 'assistant')
      or jsonb_typeof(item->'id') <> 'string'
      or char_length(coalesce(item->>'content', '')) > 100000
  ) then
    raise exception using errcode = '22023', message = 'invalid_message_snapshot';
  end if;

  snapshot_hash := encode(
    extensions.digest(convert_to(jsonb_build_object('title', p_title, 'messages', p_messages)::text, 'UTF8'), 'sha256'),
    'hex'
  );

  select c.revision, c.last_snapshot_hash
  into current_revision, current_hash
  from public.conversations c
  where c.tenant_id = p_tenant_id and c.id = p_conversation_id and c.created_by = p_user_id
  for update;

  if not found then
    if p_expected_revision is not null then
      raise exception using errcode = 'P0002', message = 'conversation_not_found';
    end if;
    insert into public.conversations (
      tenant_id, id, created_by, title, created_at, updated_at, revision, last_snapshot_hash
    ) values (
      p_tenant_id, p_conversation_id, p_user_id, p_title,
      coalesce(p_created_at, now()), now(), 1, snapshot_hash
    );
    next_revision := 1;
  else
    if current_hash = snapshot_hash and (
      (p_expected_revision is null and current_revision = 1)
      or current_revision = p_expected_revision + 1
    ) then
      return current_revision;
    end if;
    if p_expected_revision is null or current_revision <> p_expected_revision then
      raise exception using errcode = '40001', message = 'conversation_revision_conflict';
    end if;
    next_revision := current_revision + 1;
    update public.conversations
    set title = p_title, updated_at = now(), revision = next_revision,
        last_snapshot_hash = snapshot_hash
    where tenant_id = p_tenant_id and id = p_conversation_id and created_by = p_user_id;
  end if;

  update public.messages set is_active = false
  where tenant_id = p_tenant_id and conversation_id = p_conversation_id and is_active;

  for message_row, message_index in
    select item, item_order
    from jsonb_array_elements(p_messages) with ordinality as rows(item, item_order)
  loop
    model_id := null;
    if nullif(message_row->>'model', '') is not null then
      select mv.id into model_id
      from public.model_versions mv
      where mv.model_slug = message_row->>'model' and mv.is_active
      order by mv.created_at desc
      limit 1;
    end if;
    select m.sequence_no into message_index
    from public.messages m
    where m.tenant_id = p_tenant_id and m.conversation_id = p_conversation_id
      and m.id = (message_row->>'id')::uuid;
    if found then
      update public.messages
      set role = message_row->>'role', content = coalesce(message_row->>'content', ''),
          status = case message_row->>'status' when 'error' then 'error' when 'stopped' then 'stopped' else 'complete' end,
          model_version_id = model_id,
          feedback = case when message_row->>'feedback' in ('up', 'down') then message_row->>'feedback' else null end,
          created_at = coalesce((message_row->>'createdAt')::timestamptz, now()), is_active = true
      where tenant_id = p_tenant_id and conversation_id = p_conversation_id
        and id = (message_row->>'id')::uuid;
    else
      select coalesce(max(m.sequence_no), 0) + 1 into message_index
      from public.messages m
      where m.tenant_id = p_tenant_id and m.conversation_id = p_conversation_id;
      insert into public.messages (
        tenant_id, id, conversation_id, sequence_no, role, content, status,
        model_version_id, feedback, created_at, is_active
      ) values (
        p_tenant_id, (message_row->>'id')::uuid, p_conversation_id, message_index,
        message_row->>'role', coalesce(message_row->>'content', ''),
        case message_row->>'status' when 'error' then 'error' when 'stopped' then 'stopped' else 'complete' end,
        model_id,
        case when message_row->>'feedback' in ('up', 'down') then message_row->>'feedback' else null end,
        coalesce((message_row->>'createdAt')::timestamptz, now()), true
      );
    end if;
  end loop;

  return next_revision;
end;
$$;

revoke all on function public.save_conversation_snapshot(uuid, uuid, uuid, text, timestamptz, integer, jsonb) from public, anon, authenticated;
grant execute on function public.save_conversation_snapshot(uuid, uuid, uuid, text, timestamptz, integer, jsonb) to service_role;

comment on function public.save_conversation_snapshot(uuid, uuid, uuid, text, timestamptz, integer, jsonb)
is 'Atomically saves an owned conversation snapshot. Caller must verify the Supabase Auth user before passing p_user_id.';
