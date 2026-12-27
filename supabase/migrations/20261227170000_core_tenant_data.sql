-- RIKE-AI core tenant data model. Expand-only; existing auth and admin tables remain intact.
-- Run through Supabase migrations after reviewing in the Supabase SQL Editor.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 160),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tenant_memberships (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index if not exists tenant_memberships_user_idx on public.tenant_memberships (user_id, tenant_id);

create table if not exists public.app_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  user_id uuid not null,
  label text check (label is null or char_length(label) <= 120),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, user_id) references public.tenant_memberships (tenant_id, user_id) on delete cascade,
  check (expires_at is null or expires_at > created_at)
);
create index if not exists app_sessions_user_active_idx on public.app_sessions (tenant_id, user_id, last_seen_at desc) where revoked_at is null;

create table if not exists public.model_versions (
  id uuid primary key default gen_random_uuid(),
  model_slug text not null check (char_length(model_slug) between 1 and 120),
  version text not null check (char_length(version) between 1 and 120),
  provider text not null check (char_length(provider) between 1 and 80),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (model_slug, version)
);
create index if not exists model_versions_active_idx on public.model_versions (model_slug, created_at desc) where is_active;

create table if not exists public.conversations (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  created_by uuid not null,
  title text not null default 'New chat' check (char_length(title) between 1 and 500),
  model_version_id uuid references public.model_versions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, created_by) references public.tenant_memberships (tenant_id, user_id) on delete restrict
);
create index if not exists conversations_tenant_updated_idx on public.conversations (tenant_id, updated_at desc);
create index if not exists conversations_creator_updated_idx on public.conversations (tenant_id, created_by, updated_at desc);

create table if not exists public.messages (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid not null,
  conversation_id uuid not null,
  sequence_no bigint not null check (sequence_no > 0),
  role text not null check (role in ('system', 'user', 'assistant', 'tool')),
  content text not null default '',
  status text not null default 'complete' check (status in ('complete', 'stopped', 'error')),
  model_version_id uuid references public.model_versions (id) on delete set null,
  token_input integer check (token_input is null or token_input >= 0),
  token_output integer check (token_output is null or token_output >= 0),
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, conversation_id, sequence_no),
  foreign key (tenant_id, conversation_id) references public.conversations (tenant_id, id) on delete cascade
);
create index if not exists messages_conversation_order_idx on public.messages (tenant_id, conversation_id, sequence_no);
create index if not exists messages_created_idx on public.messages (tenant_id, created_at desc);

create table if not exists public.attachment_metadata (
  id uuid not null default gen_random_uuid(),
  tenant_id uuid not null,
  message_id uuid not null,
  storage_object_key text not null check (char_length(storage_object_key) between 1 and 1024),
  file_name text not null check (char_length(file_name) between 1 and 255),
  media_type text not null check (char_length(media_type) between 1 and 160),
  byte_size bigint not null check (byte_size >= 0),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, storage_object_key),
  foreign key (tenant_id, message_id) references public.messages (tenant_id, id) on delete cascade
);
create index if not exists attachment_message_idx on public.attachment_metadata (tenant_id, message_id, created_at);

create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  user_id uuid not null,
  conversation_id uuid,
  message_id uuid,
  model_version_id uuid references public.model_versions (id) on delete set null,
  event_type text not null check (event_type in ('inference', 'embedding', 'transcription', 'storage')),
  input_units bigint not null default 0 check (input_units >= 0),
  output_units bigint not null default 0 check (output_units >= 0),
  unit_name text not null default 'tokens' check (char_length(unit_name) between 1 and 40),
  occurred_at timestamptz not null default now(),
  foreign key (tenant_id, user_id) references public.tenant_memberships (tenant_id, user_id) on delete restrict
  -- Conversation/message IDs are historical references by design: their deletion
  -- must not erase or block immutable usage accounting records.
);
create index if not exists usage_tenant_time_idx on public.usage_events (tenant_id, occurred_at desc);
create index if not exists usage_user_time_idx on public.usage_events (tenant_id, user_id, occurred_at desc);

create table if not exists public.audit_events (
  id bigint generated always as identity primary key,
  tenant_id uuid,
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null check (char_length(action) between 1 and 120),
  target_type text not null check (char_length(target_type) between 1 and 120),
  target_id text,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default now(),
  foreign key (tenant_id) references public.tenants (id) on delete set null
);
create index if not exists audit_tenant_time_idx on public.audit_events (tenant_id, occurred_at desc);
create index if not exists audit_actor_time_idx on public.audit_events (actor_user_id, occurred_at desc);

create or replace function public.has_tenant_membership(target_tenant uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.tenant_memberships tm
    where tm.tenant_id = target_tenant and tm.user_id = (select auth.uid())
  );
$$;
revoke all on function public.has_tenant_membership(uuid) from public, anon;
grant execute on function public.has_tenant_membership(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_memberships enable row level security;
alter table public.app_sessions enable row level security;
alter table public.model_versions enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.attachment_metadata enable row level security;
alter table public.usage_events enable row level security;
alter table public.audit_events enable row level security;

revoke all on public.profiles, public.tenants, public.tenant_memberships, public.app_sessions,
  public.model_versions, public.conversations, public.messages, public.attachment_metadata,
  public.usage_events, public.audit_events from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.tenants, public.tenant_memberships, public.model_versions to authenticated;
grant select, insert, update, delete on public.app_sessions, public.conversations, public.messages, public.attachment_metadata to authenticated;
grant select on public.usage_events to authenticated;
grant all on public.profiles, public.tenants, public.tenant_memberships, public.app_sessions,
  public.model_versions, public.conversations, public.messages, public.attachment_metadata,
  public.usage_events, public.audit_events to service_role;
grant usage, select on sequence public.audit_events_id_seq to service_role;

drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select on public.profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists profiles_self_insert on public.profiles;
create policy profiles_self_insert on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists tenants_member_read on public.tenants;
create policy tenants_member_read on public.tenants for select to authenticated using (public.has_tenant_membership(id));
drop policy if exists memberships_self_read on public.tenant_memberships;
create policy memberships_self_read on public.tenant_memberships for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists sessions_self_access on public.app_sessions;
create policy sessions_self_access on public.app_sessions for all to authenticated using (user_id = (select auth.uid()) and public.has_tenant_membership(tenant_id)) with check (user_id = (select auth.uid()) and public.has_tenant_membership(tenant_id));
drop policy if exists models_authenticated_read on public.model_versions;
create policy models_authenticated_read on public.model_versions for select to authenticated using (true);
drop policy if exists conversations_member_access on public.conversations;
create policy conversations_member_access on public.conversations for all to authenticated using (public.has_tenant_membership(tenant_id)) with check (public.has_tenant_membership(tenant_id) and public.has_tenant_membership(tenant_id));
drop policy if exists messages_member_access on public.messages;
create policy messages_member_access on public.messages for all to authenticated using (public.has_tenant_membership(tenant_id)) with check (public.has_tenant_membership(tenant_id));
drop policy if exists attachments_member_access on public.attachment_metadata;
create policy attachments_member_access on public.attachment_metadata for all to authenticated using (public.has_tenant_membership(tenant_id)) with check (public.has_tenant_membership(tenant_id));
drop policy if exists usage_member_read on public.usage_events;
create policy usage_member_read on public.usage_events for select to authenticated using (public.has_tenant_membership(tenant_id));
-- Audit events are intentionally inaccessible to end users; trusted server code writes via service_role.

comment on table public.app_sessions is 'Application session metadata only; never store auth refresh/access tokens here.';
comment on table public.attachment_metadata is 'Metadata and Storage object key only. File bytes belong in a private Supabase Storage bucket.';
comment on table public.audit_events is 'Append-only by application convention; service-role writes only. Do not put message bodies or secrets in details.';
