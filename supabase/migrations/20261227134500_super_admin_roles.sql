-- RIKE-AI: roles and protected Super Admin
-- Applied to the linked Supabase project (cykexsyrjenklgsxqare).
--
-- Roles live in public.user_roles. Only the service role (server) can write.
-- Signed-in users can read only their own role row.
-- A super_admin row is always protected:
--   * the role row cannot be deleted or changed,
--   * the auth user cannot be deleted, banned or have its email changed.

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  is_protected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.user_roles is
  'RIKE-AI roles. Written by the service role only. Protected rows cannot be changed or deleted.';

alter table public.user_roles enable row level security;

revoke all on public.user_roles from anon, authenticated;
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

drop policy if exists "Users can read their own role" on public.user_roles;
create policy "Users can read their own role"
  on public.user_roles
  for select
  to authenticated
  using (auth.uid() = user_id);

-- Role-row guard: auto-protect super_admin, block changes/deletes of protected rows.
create or replace function public.protect_super_admin_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'super_admin' or old.is_protected then
      raise exception 'Protected super admin role cannot be deleted.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.role = 'super_admin' then
      new.is_protected := true;
    end if;
    return new;
  end if;

  -- UPDATE
  if old.role = 'super_admin' or old.is_protected then
    if new.user_id is distinct from old.user_id
       or new.role is distinct from old.role
       or new.is_protected is distinct from old.is_protected then
      raise exception 'Protected super admin role cannot be changed.' using errcode = '42501';
    end if;
  end if;

  if new.role = 'super_admin' then
    new.is_protected := true;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists user_roles_protect_super_admin on public.user_roles;
create trigger user_roles_protect_super_admin
  before insert or update or delete on public.user_roles
  for each row execute function public.protect_super_admin_role();

-- Auth-user guard: a protected super admin cannot be deleted.
create or replace function public.protect_auth_user_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.user_roles
    where user_id = old.id and (role = 'super_admin' or is_protected)
  ) then
    raise exception 'This account is protected and cannot be deleted.' using errcode = '42501';
  end if;
  return old;
end;
$$;

drop trigger if exists protect_super_admin_user_delete on auth.users;
create trigger protect_super_admin_user_delete
  before delete on auth.users
  for each row execute function public.protect_auth_user_delete();

-- Auth-user guard: a protected super admin email cannot be changed and the user cannot be banned.
create or replace function public.protect_auth_user_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.user_roles
    where user_id = old.id and (role = 'super_admin' or is_protected)
  ) then
    if new.email is distinct from old.email then
      raise exception 'The protected super admin email cannot be changed.' using errcode = '42501';
    end if;
    if new.banned_until is distinct from old.banned_until then
      raise exception 'The protected super admin cannot be banned.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_super_admin_user_update on auth.users;
create trigger protect_super_admin_user_update
  before update on auth.users
  for each row execute function public.protect_auth_user_update();
