-- Persist accessibility options alongside the existing per-user preferences.
alter table public.user_preferences
  add column if not exists reduce_motion boolean not null default false,
  add column if not exists high_contrast boolean not null default false;

comment on column public.user_preferences.reduce_motion is
  'User preference to reduce non-essential interface motion.';
comment on column public.user_preferences.high_contrast is
  'User preference for stronger text and control contrast.';
