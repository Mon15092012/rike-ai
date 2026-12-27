-- Search and archive filters. Search indexes contain no data outside the
-- already tenant-scoped base tables and the service-role-only query function.
create extension if not exists pg_trgm with schema extensions;

create index if not exists conversations_title_trgm_idx
  on public.conversations using gin (title extensions.gin_trgm_ops);
create index if not exists conversations_owner_archive_order_idx
  on public.conversations (tenant_id, created_by, archived_at, updated_at desc, id desc);
create index if not exists messages_active_content_trgm_idx
  on public.messages using gin (content extensions.gin_trgm_ops)
  where is_active;

drop function if exists public.search_conversations(uuid, uuid, text, text, timestamptz, uuid, integer);

create or replace function public.search_conversations(
  p_tenant_id uuid,
  p_user_id uuid,
  p_query text,
  p_archived text,
  p_after_updated_at timestamptz,
  p_after_id uuid,
  p_limit integer
)
returns table (
  id uuid,
  title text,
  created_at timestamptz,
  updated_at timestamptz,
  revision bigint,
  archived_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.tenant_memberships tm
    where tm.tenant_id = p_tenant_id and tm.user_id = p_user_id
  ) then
    raise exception using errcode = '42501', message = 'tenant_access_denied';
  end if;
  if p_query is null or char_length(p_query) > 200
     or p_archived not in ('active', 'archived', 'all')
     or p_limit not between 1 and 101
     or ((p_after_updated_at is null) <> (p_after_id is null)) then
    raise exception using errcode = '22023', message = 'invalid_conversation_search';
  end if;

  return query
    select c.id, c.title, c.created_at, c.updated_at, c.revision, c.archived_at
    from public.conversations c
    where c.tenant_id = p_tenant_id
      and c.created_by = p_user_id
      and (p_archived = 'all'
        or (p_archived = 'archived' and c.archived_at is not null)
        or (p_archived = 'active' and c.archived_at is null))
      and (p_query = ''
        or c.title ilike ('%' || p_query || '%')
        or exists (
          select 1 from public.messages m
          where m.tenant_id = c.tenant_id
            and m.conversation_id = c.id
            and m.is_active
            and m.content ilike ('%' || p_query || '%')
        ))
      and (p_after_updated_at is null
        or c.updated_at < p_after_updated_at
        or (c.updated_at = p_after_updated_at and c.id < p_after_id))
    order by c.updated_at desc, c.id desc
    limit p_limit;
end;
$$;

revoke all on function public.search_conversations(uuid, uuid, text, text, timestamptz, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.search_conversations(uuid, uuid, text, text, timestamptz, uuid, integer)
  to service_role;
comment on function public.search_conversations(uuid, uuid, text, text, timestamptz, uuid, integer)
  is 'Searches one authenticated user’s tenant-scoped conversations and active message text.';
