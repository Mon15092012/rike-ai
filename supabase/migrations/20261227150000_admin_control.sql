-- RIKE-AI: models, plans, user plans, and app control for the Super Admin panel.
-- Expand-only. Existing user_roles data is preserved.
-- Rollback (manual, after taking the panel offline):
--   drop trigger if exists assign_default_plan_on_signup on auth.users;
--   drop function if exists public.assign_default_plan();
--   drop table if exists public.user_plans;
--   drop table if exists public.ai_models;
--   drop table if exists public.plans;
--   drop table if exists public.app_control;

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text not null default '',
  price_monthly numeric(10, 2) not null default 0,
  currency text not null default 'BDT',
  rank integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id uuid not null references public.plans (id),
  status text not null default 'active' check (status in ('active', 'trial', 'expired', 'cancelled')),
  assigned_at timestamptz not null default now(),
  assigned_by uuid references auth.users (id),
  notes text not null default ''
);

create table if not exists public.ai_models (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text not null default '',
  provider text not null default 'rike',
  enabled boolean not null default true,
  is_default boolean not null default false,
  min_plan_slug text not null default 'free',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ai_models_one_default
  on public.ai_models (is_default)
  where is_default;

create table if not exists public.app_control (
  id integer primary key default 1 check (id = 1),
  maintenance_mode boolean not null default false,
  signup_enabled boolean not null default true,
  voice_enabled boolean not null default true,
  attachments_enabled boolean not null default true,
  paste_images_enabled boolean not null default true,
  max_attachments integer not null default 6 check (max_attachments between 1 and 12),
  max_attachment_mb integer not null default 10 check (max_attachment_mb between 1 and 50),
  announcement text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.plans (slug, name, description, price_monthly, currency, rank, is_active)
values
  ('free', 'Free', 'Starter access for every new account.', 0, 'BDT', 0, true),
  ('pro', 'Pro', 'Faster replies and stronger models.', 499, 'BDT', 1, true),
  ('business', 'Business', 'Highest limits for teams.', 1499, 'BDT', 2, true)
on conflict (slug) do nothing;

insert into public.ai_models (slug, name, description, provider, enabled, is_default, min_plan_slug, sort_order)
values
  ('rike-live-1', 'RIKE Live 1.0', 'Default live model for everyday chats.', 'rike', true, true, 'free', 0),
  ('rike-fast', 'RIKE Fast', 'Shorter, quicker live replies.', 'rike', true, false, 'free', 1),
  ('rike-pro', 'RIKE Pro', 'Detailed live replies for Pro and Business plans.', 'rike', true, false, 'pro', 2),
  ('rike-vision', 'RIKE Vision', 'Image-aware live model for Pro and Business plans.', 'rike', true, false, 'pro', 3)
on conflict (slug) do nothing;

insert into public.app_control (id)
values (1)
on conflict (id) do nothing;

insert into public.user_plans (user_id, plan_id)
select u.id, p.id
from auth.users u
cross join public.plans p
where p.slug = 'free'
on conflict (user_id) do nothing;

create or replace function public.assign_default_plan()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  free_plan uuid;
begin
  select id into free_plan from public.plans where slug = 'free' limit 1;
  if free_plan is not null then
    insert into public.user_plans (user_id, plan_id)
    values (new.id, free_plan)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists assign_default_plan_on_signup on auth.users;
create trigger assign_default_plan_on_signup
  after insert on auth.users
  for each row execute function public.assign_default_plan();

alter table public.plans enable row level security;
alter table public.user_plans enable row level security;
alter table public.ai_models enable row level security;
alter table public.app_control enable row level security;

revoke all on public.plans from anon, authenticated;
revoke all on public.user_plans from anon, authenticated;
revoke all on public.ai_models from anon, authenticated;
revoke all on public.app_control from anon, authenticated;

grant select on public.plans to authenticated;
grant select on public.user_plans to authenticated;
grant select on public.ai_models to authenticated;
grant select on public.app_control to authenticated;
grant select on public.app_control to anon;

grant all on public.plans to service_role;
grant all on public.user_plans to service_role;
grant all on public.ai_models to service_role;
grant all on public.app_control to service_role;

drop policy if exists "Anyone can read app control" on public.app_control;
create policy "Anyone can read app control"
  on public.app_control
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can read active plans" on public.plans;
create policy "Users can read active plans"
  on public.plans
  for select
  to authenticated
  using (is_active = true);

drop policy if exists "Users can read enabled models" on public.ai_models;
create policy "Users can read enabled models"
  on public.ai_models
  for select
  to authenticated
  using (enabled = true);

drop policy if exists "Users can read their own plan" on public.user_plans;
create policy "Users can read their own plan"
  on public.user_plans
  for select
  to authenticated
  using (auth.uid() = user_id);
