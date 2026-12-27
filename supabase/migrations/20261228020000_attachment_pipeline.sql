-- Private user-owned attachment objects. Expand-only.
-- Bytes stay in private storage. This table stores metadata, hash, and scan status.

create table if not exists public.user_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 255),
  media_type text not null check (char_length(media_type) between 1 and 160),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status text not null check (scan_status in ('not_configured', 'clean', 'blocked')),
  scanner text not null default 'none' check (char_length(scanner) between 1 and 80),
  extract_status text not null check (extract_status in ('extracted', 'unsupported', 'empty')),
  extracted_text text not null default '' check (char_length(extracted_text) <= 4000),
  storage_object_key text not null check (char_length(storage_object_key) between 1 and 1024),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (user_id, storage_object_key)
);
create index if not exists user_attachments_user_idx
  on public.user_attachments (user_id, created_at desc);

alter table public.user_attachments enable row level security;

revoke all on public.user_attachments from anon, authenticated;
grant select, insert, update, delete on public.user_attachments to authenticated;
grant all on public.user_attachments to service_role;

drop policy if exists user_attachments_self_access on public.user_attachments;
create policy user_attachments_self_access on public.user_attachments
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public)
values ('rike-attachments', 'rike-attachments', false)
on conflict (id) do update set public = false;

comment on table public.user_attachments is
  'Private attachment metadata. File bytes belong in the private rike-attachments bucket or local private store.';
