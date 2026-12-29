# Authentication and authorization

## Current design

Supabase Auth is the non-AI identity provider for email/password, email OTP,
OAuth, password recovery, and refreshable sessions. The browser SDK uses the
publishable key. The service-role secret is server-only and used only by
server-side administration routes. Application code must call `auth.getUser()`
before sensitive server actions; Proxy `getClaims()` is an optimistic session
gate and is not a role or tenant authorization decision.

After authentication, return navigation is restricted by `safeReturnPath()` to
same-origin absolute app paths. Passwords are validated client-side for user
feedback and validated again by Supabase Auth. Recovery OTP verification issues
the Supabase session used to change the password; generic confirmation text
avoids account-existence disclosure. Supabase owns OTP expiry, OTP attempt
limits, recovery-token validity, refresh-token rotation and revocation.

Session lifecycle:

- Supabase SSR cookies are refreshed in `src/lib/supabase/proxy.ts` using the
  installed Next.js 16 Proxy convention.
- Sign out locally ends the current session; sign out globally asks Supabase
  Auth to revoke all of the user's sessions. The client clears its local auth
  state and navigates away only after Supabase reports success; rejected
  requests surface as generic network or provider errors.
- Initial client session hydration settles its loading state even when an auth
  request rejects. Login and signup handle rejected network requests without
  leaving submit controls stuck in a busy state.
- Server routes verify the current user with `auth.getUser()` before work.
- `public.app_sessions` is metadata only and must not replace Supabase Auth
  sessions or contain their tokens.

## Tenant and role authorization

`tenant_memberships` is the source of tenant membership and role. Tenant-owned
tables use RLS through `public.has_tenant_membership(tenant_id)`. The service
role is used only on trusted server code and must never reach client bundles.
`user_roles` is a separate global application role for admin functions; only
`super_admin` passes the super-admin guard. A client-visible role is display
state and cannot grant server access. Protected super-admin restrictions are
also enforced by database triggers.

Run `supabase/tests/tenant_isolation.test.sql` to prove two users see only their
own tenant, conversation, and message. Test rows are inserted in a transaction
and rolled back. Do not disable RLS or run privileged tests against production
without preserving the rollback boundary.

## Rate limits

Email/password login, signup, OTP verification/resend, and recovery are sent to
Supabase Auth, so the provider's server-side Auth rate limits are the enforcement
point. The resend countdown in the UI is only a usability hint. The linked
project was checked in **Authentication → Rate Limits**. Current visible settings
are 150 sign-in/token-refresh requests per 5 minutes per IP, 30 OTP/magic-link
verifications per 5 minutes per IP, 30 signup/OTP/recovery/resend/user-update
requests per 5 minutes per IP (applied per endpoint), and a 60-second minimum
email interval per user when custom SMTP is configured. The email-per-hour
control was redacted in the dashboard accessibility view and is not recorded
here. No rate-limit value was changed. Consider CAPTCHA protection for public
signup/recovery if abuse is observed.

Admin and account APIs still require a valid session and role/ownership check.
If adding high-volume application endpoints, add a shared server-side limiter
before exposing them; a process-local counter is not sufficient in a scaled or
serverless deployment.

## MFA-ready plan

The linked project has TOTP MFA enabled and the dashboard's “Limit duration of
AAL1 sessions” switch is on. The app does not yet provide factor enrollment or
challenge UI and does not require AAL2 in route handlers. Before requiring MFA:

1. Enable the Supabase Auth TOTP factor in the project.
2. Add an account enrollment flow using `auth.mfa.enroll`, QR/secret display,
   `auth.mfa.challenge`, and `auth.mfa.verify`; offer factor removal only after
   reauthentication.
3. Add a recovery path that does not expose factor secrets and document backup
   procedures.
4. Require `aal2` for admin role changes, account deletion, and other sensitive
   actions using the authenticated user's assurance level.
5. Test factor setup, failed challenge, removal, session refresh, and downgrade
   behavior before enforcing `aal2` broadly.

Do not infer MFA from a client flag. Read the assurance level from the verified
Supabase session on the server. Until app enrollment and challenge flows exist,
protected routes remain session plus role gated and do not claim MFA enforcement.
The project-side AAL1 duration setting may terminate sessions that do not verify
a factor within its configured window.

## Cost and operational notes

No identity provider, paid service, AI endpoint, or runtime dependency was added.
Supabase Auth email delivery and database usage follow the linked project's
current plan and usage; those costs were not measured or inferred here. Email
templates, provider SMTP, redirect allowlists, and Auth rate-limit settings are
project configuration and must be reviewed separately.
