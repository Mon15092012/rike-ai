# RIKE-AI authentication setup

This app uses **Supabase Auth**. The chat UI stays the same. Only signed-in users can open `/`.

Linked project: **Rike AI** (`cykexsyrjenklgsxqare`).

## 1. Environment variables

Copy `.env.example` to `.env.local` if needed. Keep secret keys out of frontend code.

```
NEXT_PUBLIC_SUPABASE_URL=https://cykexsyrjenklgsxqare.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...

# Server only. Used by POST /api/account/delete. Never prefix with NEXT_PUBLIC_.
SUPABASE_SECRET_KEY=sb_secret_...
# Legacy name also accepted:
# SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

Restart `npm run dev` after changing `.env.local`.

Where to copy the keys:

1. Open [Supabase Dashboard](https://supabase.com/dashboard/project/cykexsyrjenklgsxqare).
2. Go to **Project Settings → API Keys**.
3. Copy the **Project URL** and the **publishable** key into the `NEXT_PUBLIC_` variables.
4. Copy the **secret** key (or the legacy **service_role** key) into `SUPABASE_SECRET_KEY`.

## 2. Confirm email and OTP (not a magic link)

Email confirmation must stay on so the app can send a 6-digit code.

1. Open **Authentication → Sign In / Providers → Email**.
2. Enable Email.
3. Turn **Confirm email** on.
4. Leave signup enabled.

The app verifies codes with `verifyOtp`. The email itself must include `{{ .Token }}`. Default templates send a **link**. Change the templates so they send the code.

### Free plan template lock

On the Free plan, projects created on or after 3 June 2026 cannot edit templates while they use Supabase’s built-in mailer. The Emails page then shows **Set up custom SMTP to edit templates**.

To edit templates, do one of these:

- **Authentication → Emails → SMTP Settings**: add custom SMTP, then edit templates.
- Or upgrade the project plan.

Until templates include `{{ .Token }}`, signup still creates the user, but the inbox message is a confirmation **link**, not a 6-digit code.

## 3. Email templates

Open **Authentication → Emails → Templates**.

Use the code, not `{{ .ConfirmationURL }}`. If a template still contains a link, mail clients can consume it.

### Confirm sign up

Subject: `Your RIKE-AI confirmation code`

```html
<h2>Confirm your RIKE-AI email</h2>
<p>Enter this 6-digit code in RIKE-AI:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:700;">{{ .Token }}</p>
<p>This code expires shortly. If you did not create an account, ignore this email.</p>
```

### Magic link or OTP

Used when an unconfirmed user asks to resend, depending on project settings.

Subject: `Your RIKE-AI sign-in code`

```html
<h2>Your RIKE-AI code</h2>
<p>Enter this 6-digit code:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:700;">{{ .Token }}</p>
<p>If you did not request this, ignore this email.</p>
```

### Reset password

Subject: `Your RIKE-AI password reset code`

```html
<h2>Reset your RIKE-AI password</h2>
<p>Enter this 6-digit code in RIKE-AI:</p>
<p style="font-size:28px;letter-spacing:6px;font-weight:700;">{{ .Token }}</p>
<p>If you did not request a reset, ignore this email.</p>
```

Default OTP expiry is 1 hour. Change it under Email provider settings if needed. A user can request a new code about once every 60 seconds.

## 4. URL configuration

Open **Authentication → URL Configuration**.

**Site URL** (local):

```
http://localhost:3000
```

**Redirect URLs** (add each line):

```
http://localhost:3000/**
http://127.0.0.1:3000/**
http://localhost:3100/**
http://127.0.0.1:3100/**
```

For production, set Site URL to the live origin and add `https://your-domain/**`.

The app sends OAuth users and email confirmation links back to `{origin}/auth/callback`. Email confirmation currently uses a link until the templates below include `{{ .Token }}`.

## 5. Social providers

Buttons exist for Google, GitHub, Apple, and Microsoft. Each provider stays off until you add its client credentials.

Callback URL for every provider (replace the project host if needed):

```
https://cykexsyrjenklgsxqare.supabase.co/auth/v1/callback
```

Also add the same local redirect URLs from section 4.

### Google

1. Open [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials.
2. Create an **OAuth client ID** of type **Web application**.
3. Authorized JavaScript origins: `http://localhost:3000` and your production origin.
4. Authorized redirect URI: `https://cykexsyrjenklgsxqare.supabase.co/auth/v1/callback`.
5. In Supabase: **Authentication → Sign In / Providers → Google**.
6. Enable Google. Paste the Client ID and Client Secret. Save.

### GitHub

1. Open GitHub → Settings → Developer settings → **OAuth Apps** → New OAuth App.
2. Homepage URL: `http://localhost:3000` (or production).
3. Authorization callback URL: `https://cykexsyrjenklgsxqare.supabase.co/auth/v1/callback`.
4. In Supabase: **Authentication → Sign In / Providers → GitHub**.
5. Enable GitHub. Paste Client ID and Client Secret. Save.

### Apple

1. In [Apple Developer](https://developer.apple.com/account/) create an App ID with **Sign in with Apple**.
2. Create a **Services ID**. Enable Sign in with Apple.
3. Set the return URL to `https://cykexsyrjenklgsxqare.supabase.co/auth/v1/callback`.
4. Create a Sign in with Apple **key** and note Key ID, Team ID, and the `.p8` private key.
5. In Supabase: **Authentication → Sign In / Providers → Apple**.
6. Enable Apple. Paste Services ID, Team ID, Key ID, and the private key. Save.

Apple requires a paid Apple Developer account. Localhost is limited; test Apple on a real HTTPS domain.

### Microsoft

Supabase provider id: `azure`.

1. Open [Azure Portal](https://portal.azure.com/) → Microsoft Entra ID → App registrations → New registration.
2. Supported account types: choose the audience you need (personal Microsoft accounts need “Accounts in any organizational directory and personal Microsoft accounts”).
3. Redirect URI type **Web**: `https://cykexsyrjenklgsxqare.supabase.co/auth/v1/callback`.
4. Create a client secret under Certificates & secrets.
5. API permissions: `openid`, `email`, `profile`.
6. In Supabase: **Authentication → Sign In / Providers → Azure**.
7. Enable Azure. Paste Application (client) ID and client secret. Save.
8. Set Azure Tenant URL if you do not want the default `common` tenant.

Until a provider is enabled, the matching button shows that the method is not enabled.

## 6. App routes

| Path | Who can open it |
| --- | --- |
| `/login`, `/signup`, `/forgot-password`, `/verify` | Signed-out users |
| `/reset-password` | Signed-in users (after a recovery code) |
| `/auth/callback` | OAuth return |
| `/` | Signed-in users only |
| `/admin` | Super Admin only |
| `GET /api/public-control` | Anyone; signup and maintenance flags |
| `GET /api/bootstrap` | Signed-in users; models, plan, and feature flags |
| `POST /api/account/delete` | Signed-in users; deletion runs on the server with `SUPABASE_SECRET_KEY` |
| `/api/admin/*` | Super Admin only |

## 7. Account flows

- **Sign up:** name, email, password → 6-digit code → chat.
- **Log in / log out.**
- **Forgot password:** email → 6-digit code → new password.
- **Settings → Account:** linked methods, change password, log out, log out from all devices, delete account.
- Sign-up and forgot-password screens do **not** say whether an email is already registered.

## 8. Local checks

```bash
npm run dev
```

Open `http://localhost:3000`. You should land on `/login` when signed out.

Automated auth guard tests:

```bash
npm run test:auth
```

Tenant RLS isolation test (transaction rolls back its fixtures):

```bash
npx supabase test db
```

See [AUTH_SECURITY.md](AUTH_SECURITY.md) for session lifecycle, role and tenant
authorization, rate-limit ownership, and MFA readiness. The numeric Auth rate
limits and MFA configuration are project settings and are not asserted by the
local code tests.

1. Sign up with a real inbox you can open.
2. Confirm the email contains a 6-digit code, not only a link.
3. Enter a wrong code and confirm the error.
4. Enter the real code and confirm the chat opens.
5. Log out, then log in again.
6. Use Forgot password with the same inbox.
7. Open Settings → Account and confirm the email identity is listed.
8. Delete a throwaway account and confirm `POST /api/account/delete` succeeds.
