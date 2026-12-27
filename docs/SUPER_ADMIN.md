# RIKE-AI Super Admin (protected)

One protected Super Admin account exists in the linked Supabase project
(`cykexsyrjenklgsxqare`):

| Field | Value |
| --- | --- |
| Email | `rizooanmon@gmail.com` |
| User id | `a3e4dbbc-75d8-40d0-b8ae-ff70d602d6a9` |
| Email confirmed | yes |
| Password | none yet (the owner sets it at first login) |
| Role | `super_admin` in `public.user_roles` |
| Protected | `is_protected = true` |

## First login: set your password

The account has **no password**. Do this once:

1. Open the app and go to **Log in → Forgot password** (`/forgot-password`).
2. Enter `rizooanmon@gmail.com`.
3. Enter the 6-digit code from the email (check that the Supabase email
   template sends `{{ .Token }}`, see `docs/AUTH_SETUP.md`).
4. Choose your new password on `/reset-password`.

After that, log in normally with email and password. The password is never
created, stored or printed by a script.

## What "protected" means

Two layers protect this account:

1. **Database triggers** (`supabase/migrations/20261227134500_super_admin_roles.sql`)
   - `public.user_roles` row with `role = 'super_admin'` is always
     `is_protected = true` (trigger on insert/update).
   - Updating or deleting that role row raises an error (HTTP 403).
   - Deleting, banning or changing the email of the auth user raises an error,
     even for the service role / Admin API.
2. **App guards**
   - `POST /api/account/delete` returns HTTP 403 for a protected account
     before calling the Admin API.
   - Settings → Account shows a "Super Admin" badge and hides the delete
     account form for protected accounts.

Verified against the live project (service role key, bypassing RLS):

| Attempt | Result |
| --- | --- |
| `PATCH user_roles` set `role = 'user'` | blocked, 403 "Protected super admin role cannot be changed." |
| `DELETE user_roles` row | blocked, 403 "Protected super admin role cannot be deleted." |
| Admin API delete user | blocked, 500 "Database error deleting user"; user still exists |
| Admin API ban user | blocked, 500 "Error updating user"; `banned_until` stays null |

Normal users can still be deleted as before (the guard only checks protected
rows).

## Files

- `supabase/migrations/20261227134500_super_admin_roles.sql` — table, RLS,
  policies, guard triggers (already applied to the linked project).
- `scripts/setup-super-admin.mjs` — creates/repairs the account and role;
  safe to run again: `node scripts/setup-super-admin.mjs`.
- `src/lib/auth/roles.ts` — role types and `fetchAccountRole()`.
- `src/lib/auth/AuthProvider.tsx` — exposes `role`, `isProtected`,
  `isSuperAdmin` to the UI.
- `src/components/auth/AccountSettings.tsx` — Super Admin badge, no delete
  form for protected accounts.
- `src/app/api/account/delete/route.ts` — server guard (403 for protected).
- `src/app/admin/page.tsx` — Super Admin control panel (`/admin`).
- `src/app/api/admin/*` — models, users, plans, and app control. Super Admin only.
- `supabase/migrations/20261227150000_admin_control.sql` — plans, models, user plans, app control (applied to the linked project).

## Notes

- The service role key (`SUPABASE_SECRET_KEY`) is needed only on the server
  and in `scripts/`. It lives in `.env.local` (git-ignored) and is never sent
  to the browser or printed in chat.
- `public.user_roles` has Row Level Security. Signed-in users can read only
  their own role row. Only the service role can write.
- Changing the protection rules needs a new migration; editing the role row
  from the dashboard SQL editor is also blocked while the triggers exist.
