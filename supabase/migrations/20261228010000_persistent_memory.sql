-- User-controlled preferences and persistent memory. Expand-only.
-- Working memory stays process-local and is not stored here.

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  language text not null default 'auto' check (language in ('auto', 'bn', 'en')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  user_name text not null default '' check (char_length(user_name) <= 40),
  response_style text not null default 'balanced' check (response_style in ('balanced', 'concise', 'detailed')),
  model_slug text not null default 'rike-live-1' check (char_length(model_slug) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_memory_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 240),
  provenance_source text not null check (provenance_source in ('user_entered', 'legacy_local_note')),
  confidence numeric not null default 1 check (confidence = 1),
  consent boolean not null,
  sensitive_category text not null default 'none' check (
    sensitive_category in ('none', 'health', 'religion', 'politics', 'sexuality', 'ethnicity', 'biometric')
  ),
  lawful_basis text not null default '' check (char_length(lawful_basis) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_memory_consent_required check (consent in (true, false)),
  constraint user_memory_sensitive_basis check (
    sensitive_category = 'none' or (consent = true and char_length(lawful_basis) >= 1) or consent = false
  )
);
create index if not exists user_memory_records_user_idx
  on public.user_memory_records (user_id, updated_at desc);

alter table public.user_preferences enable row level security;
alter table public.user_memory_records enable row level security;

revoke all on public.user_preferences, public.user_memory_records from anon, authenticated;
grant select, insert, update, delete on public.user_preferences, public.user_memory_records to authenticated;
grant all on public.user_preferences, public.user_memory_records to service_role;

drop policy if exists user_preferences_self_access on public.user_preferences;
create policy user_preferences_self_access on public.user_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists user_memory_records_self_access on public.user_memory_records;
create policy user_memory_records_self_access on public.user_memory_records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

comment on table public.user_memory_records is
  'User-controlled persistent memory. No inferred traits. Sensitive categories need consent and a lawful basis.';
