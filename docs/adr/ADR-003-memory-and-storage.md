# ADR-003 — Memory, identity, and storage

Status: Accepted for MVP planning
Date: 2026-12-27
Scope: Memory, chat persistence, identity, admin data

## Context

Identity and admin data use Supabase:

- Auth uses Supabase email/password, OTP, password reset, and OAuth.
- `public.user_roles` stores roles and has RLS and protection triggers.
- `public.plans`, `public.user_plans`, `public.ai_models`, and
  `public.app_control` hold admin control data.
- Server routes use the secret key through `createAdminClient()`.
- Admin APIs check `requireSuperAdmin()`.

Chat history, settings, and memory notes use browser `localStorage` under the
`rike.v1.*` keys. They are not in Supabase. They are not encrypted. They do
not sync across devices. Clearing browser data deletes them. Account delete
does not clear them from the browser.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Supabase Auth + admin tables; `localStorage` for chat in MVP (chosen) | Matches current code. No chat data on the server yet. Keeps RLS work for a tested step. | Single browser. Unencrypted. No sync. User can lose data by clearing the browser. |
| B. Move chat to Supabase Postgres with RLS now | Cross-device sync. Server-side retention and delete control. | Needs new tables, RLS policies, live tests, migration, and an account-delete change. Not ready now. |
| C. Use IndexedDB for chat now | Larger local storage. | Does not solve sync, encryption, or deletion. Adds a rewrite with no MVP gain. |
| D. Custom auth | Full control over identity data. | Replaces working auth, MFA, OTP, OAuth, and RLS patterns. High risk. Rejected. |

## Decision

Use option A for the MVP:

1. Keep Supabase Auth as the identity service.
2. Keep Supabase Postgres for roles, plans, models, and app control. Keep all
   admin access server-side with RLS and role checks.
3. Keep chat conversations, settings, and memory notes in browser
   `localStorage` for the MVP. The `StorageService` interface stays the only
   storage boundary used by app state.
4. Define the "memory" boundary clearly:
   - Working context is the history plus saved memory notes sent to the model
     gateway for one reply.
   - Saved memory is user-managed notes in the memory store.
   - No long-term vector memory or automatic profile building is in the MVP.
5. Move chat storage to Supabase Postgres with RLS after the MVP baseline
   tests and live RLS checks exist. The draft schema in `docs/API.md` is a
   starting point, not a final design.
6. The product must state that browser chats are not encrypted and do not sync.
   Account delete must not claim to erase browser history.

## Consequences

- The MVP keeps chat content off the server, which lowers server data risk.
- Users can lose history when they clear browser data or change devices.
- XSS on the origin or a shared browser profile can read `localStorage`.
- The server still processes chat content in memory to call the model.
- Admin data and auth depend on the Supabase project and its correct RLS
  policies.

## Failure domain

- Supabase Auth down: protected routes return 401; new sign-in fails.
- Supabase DB down: admin and bootstrap fail or return fallback data. Chat can
  continue only if auth still works and the model is reachable.
- Secret key leak: full Admin API access. Rotate the key and review logs.
- Browser storage full or disabled: save fails; an error banner appears. The
  current session can still hold messages in memory.
- Browser profile cleared: chat history, settings, and memory notes are lost.

## Migration path

1. Add automated tests for `LocalStorageService` and route guards first.
2. Create Supabase tables for conversations, messages, user settings, and
   memory items with RLS policies tied to `auth.uid()`.
3. Add `SupabaseStorageService` behind the existing `StorageService` interface.
4. Add a one-time import from `localStorage` with user consent. Do not delete
   local data until the server copy is confirmed.
5. Switch the factory with a feature flag. Keep the local adapter for rollback.
6. Update account-delete flow and copy to cover server chat data. Run live RLS
   tests with two normal users and one Super Admin.

## Related requirements

`FR-02`, `FR-07`, `FR-08`, `FR-13`, `FR-15`, `FR-21`, `NFR-02`, `NFR-03`,
`NFR-04`, `NFR-05`.
