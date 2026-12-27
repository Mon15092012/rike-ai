# RIKE-AI — Threat Model and Privacy Baseline

Date: 2026-12-27
Step: 04 baseline, updated for conversation persistence, the Step 06 backend
skeleton, and the Step 07 model adapter.
Status: Source review plus persistence and backend skeleton implementation.
The live SQL tenant test and two-account browser verification are still recorded
as pending below.

Sources: code and migrations inspected on 2026-12-27, `docs/REPOSITORY_AUDIT.md`,
`docs/REQUIREMENTS.md`, and `docs/adr/`.

Hard rules kept in this step:

- No third-party AI inference or agent API in production.
- Do not invent results, prices, availability, or durations.
- Record checks that ran and gaps that did not.
- Treat all user text, memory notes, file names, and model output as untrusted.

## 1. Scope and method

This baseline covers the current MVP path: web app, Next.js API routes,
Supabase Auth and admin data, browser storage, local Ollama model, optional
browser voice, attachments UI, admin panel, data scripts, and future agent and
native-client risks.

Method: source and migration review only. No penetration test, live Supabase
query, browser test, model call, or log audit was run in this step. Claims
below say "found in code" or "not verified" on purpose.

## 2. Trust boundaries and current data flow

```
User browser
  - auth session cookies (Supabase)
  - localStorage "rike.v1.*": settings and memory
  - Attachment image preview data URL in memory
        |
        | HTTPS (local dev: HTTP loopback)
        v
Next.js app (proxy + route handlers)
  - verifies session and tenant membership for chat persistence
  - admin routes check super_admin
  - uses Supabase secret key on the server only
        |                         |
        | Supabase HTTPS          | HTTP to 127.0.0.1:11434
        v                         v
Supabase Auth + Postgres     Local Ollama model
  - users, roles, plans,       - qwen2.5:1.5b
  - tenant conversations,     - no auth; loopback only
    messages, app control
```

Boundary notes found in code:

- Account, role, plan, model, and app-control data live in Supabase.
- Conversations, message text, status, model reference and feedback live in
  Supabase Postgres. Settings and memory remain in browser `localStorage` under
  prefix `rike.v1`.
- The chat route sends prompts through `ModelGateway` to the URL from
  `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`). `resolveProvider()` is
  hard-coded to Ollama. Step 06 removed the dormant hosted provider code.
- `createLocalModelGateway()` and `/api/ready` reject non-loopback model URLs.
  The gateway returns an error before any fetch when the URL is remote.
- Step 07 puts tokenization, prompt formatting, generation, cancellation,
  health, and model metadata behind the provider-neutral `ModelAdapter`. The
  only adapter is the loopback-only local Ollama adapter. Adapter tests confirm
  that a remote URL is refused before fetch for every capability and that no
  hosted key or endpoint exists in the adapter path.
- All `/api` routes use `withApiHandler`: request IDs, structured JSON logs,
  JSON validation, and one error envelope. JSON bodies are capped at 1 MiB.
  Log fields for secrets, tokens, prompts, and content are redacted.
- Voice uses the browser Web Speech API. `/api/transcribe` returns 503 because
  `resolveWhisperTarget()` returns `null`.
- Attachments now have signed-in upload routes under `/api/attachments`.
  Live bytes are stored in a private local directory. Image previews still
  stay in the browser. Chat history keeps attachment metadata. The Prompt 20
  migration was not applied to the live Supabase project.

## 3. Data classification and inventory

| Class | Meaning | Examples | Access rule |
| --- | --- | --- | --- |
| D0 Public | Safe to show to anyone | UI text, logo, public app-control flags and announcement | Public. `app_control` is readable by anon by design. |
| D1 Account | Identifies an account; limited admin use | Email, user id, name, role, plan, login times, linked sign-in methods | User can read own role/plan. Only server with secret key can list all users. |
| D2 Private content | User chat content and private inputs | Prompts, replies, titles, memory notes, feedback, settings, attachment metadata, voice transcript/audio, image preview | User browser. Server handles in memory for a reply. Local model receives prompts. |
| D3 Secret | Grants privileged access if leaked | `SUPABASE_SECRET_KEY`, future gateway tokens, OAuth/SMTP secrets | Server only. Never in client code, chat, screenshots, logs, or commits. |
| L Licensed data | Training data with license and possible personal text | Raw/processed datasets, `data/my_examples.csv`, built JSONL | Repo owner and data workers. Keep out of the runtime path. |

### Data inventory (current behavior)

| Data | Class | Where it lives now | Who can access | Current retention | Deletion status |
| --- | --- | --- | --- | --- | --- |
| Account, email, name, auth identities | D1 | Supabase Auth | User; server via secret key | Until account delete | Account delete removes auth user. Live check not run. |
| Role, plan, model, app control | D1/D0 | Supabase Postgres public tables | Server; limited RLS reads; public control flags | Until changed | User role/plan rows cascade on user delete. |
| Chats, titles, message text and feedback | D2 | Supabase Postgres, tenant scoped | Authenticated server route after session and membership checks | No approved expiry configured; server backups not verified | Conversation deletion cascades message rows. Account deletion cleanup still needs live verification. |
| Settings and memory | D2 | Browser `localStorage` `rike.v1.*` | Any user of the same browser origin; app JS | Until user deletes or clears browser data. No auto expiry found. | Memory delete exists. Account delete leaves browser data. |
| Attachment metadata and file name | D2 | Composer memory only; not persisted by the chat backend | Current browser session | Until send, remove, or reload | No chat upload or object exists |
| Image preview data URL | D2 | Browser memory only | Browser | Until removed, sent, or page reload | Not persisted |
| Chat prompt and history in flight | D2 | Next.js server memory; sent to local Ollama | Server process; local model runtime | Request duration. Server/model logs not audited. | Not persisted by app chat route |
| Voice transcript/audio | D2 | Browser memory and composer; server transcription disabled | Browser; browser speech vendor if the browser does that | Transient; vendor retention not verified | Server route has no stored audio |
| Training files and user CSV | L | `data/` and `datasets/` on disk | Repo owner and workers | No schedule found | Manual only |
| Secret keys | D3 | `.env.local` on server disk; host env | Server process and scripts | Until rotated | Manual rotation |

## 4. Threat register

Each threat lists the current exposure, impact, existing control, and required
control. Severity is an initial view for the MVP, not a measured result.

### TM-01 Account takeover

Severity: High

- Threat: Credential stuffing, weak or reused password, phishing, stolen
  session, email takeover, or abuse of password reset/OTP. Admin takeover is
  the worst case.
- Current exposure: Supabase Auth is used. Password rule in the UI is 8+
  chars with a letter and a number. OAuth buttons exist for Google, GitHub,
  Apple, and Microsoft. The repo has no MFA setup, no admin audit log, and no
  app-level login rate limit found. Live OTP/SMTP and Supabase rate limits were
  not verified. The one protected Super Admin has no password set yet per
  `docs/SUPER_ADMIN.md`; the owner must set it by password reset.
- Impact: Normal account takeover exposes that browser's local chats on the
  same device. Super Admin takeover exposes user lists, roles, plans, models,
  and app control through the Admin API.
- Existing control: Protected Super Admin triggers block delete, ban, email
  change, and role demotion. Admin APIs require `super_admin` on the server.
  Session cookies are refreshed by the proxy. Logout all devices exists.
- Required: Verify live Auth settings (OTP, SMTP, rate limits, session
  lifetime). Set the owner password and enable MFA where available. Add admin
  action audit logs. Limit repeated failed logins at the host/proxy. Do not
  write test passwords or keys to docs. Add tests for protected-account rules.
- Gap: MFA, login rate limiting, admin audit log, live auth verification.

### TM-02 Prompt injection

Severity: Medium now; High if agent tools are added

- Threat: A user or attacker puts instructions in a message, earlier history,
  memory note, or attachment file name. The model follows them instead of the
  system rule. A forged client can send any history or memory text.
- Current exposure: The client sends full history, settings, memory notes, and
  attachment names. The server enforces a 1 MiB JSON body cap and checks that
  `conversationId` is a string and `history` is a non-empty array. No history
  count, memory count, field length, or per-user rate cap is in place. The
  prompt builder puts memory notes and attachment names into the prompt. No
  tool or side effect exists today, so impact is wrong answers, policy bypass,
  and resource use.
- Impact: Unsafe or wrong replies, hidden instructions in saved chats, wasted
  local compute, and future tool misuse.
- Existing control: System prompt tells the model to refuse dangerous
  requests, ask when unclear, and not invent facts. Prompt rules are not a
  security boundary.
- Required: Treat all user text and file names as data, never as authority.
  Add server-side size and count caps. Add injection probes to the test set.
  Escape HTML and keep previews sandboxed. Never let model output grant tool
  permission, read secrets, or call a third-party API. Run approval and
  verification in code, not in the prompt.
- Gap: History/memory/field caps, rate limit, injection tests, moderation
  policy, output safety review. The 1 MiB JSON body cap exists.

### TM-03 Data leakage

Severity: High

- Threat: Local chat data is read by another person or script on the same
  browser, an XSS bug, leaked secret key, misconfigured model URL, server log
  with prompts, or browser speech vendor.
- Current exposure found in code:
  - `localStorage` keys are not scoped by user id. Another account that signs
    in on the same browser origin can see earlier local chats and settings.
  - Sign-out and account delete do not clear `localStorage`. No clear-all
    action was found.
  - Chats and memory are stored unencrypted in the browser.
  - The model gateway and readiness accept a loopback `OLLAMA_BASE_URL` only.
    A remote value is rejected before any fetch.
  - The chat route forwards prompts to the configured local model only.
  - No custom security header config was found in `next.config.ts`.
  - Server and Supabase log retention were not audited.
  - Browser speech may send audio to the browser vendor's service. The server
    transcribe route is disabled (503).
- Impact: Private chat content, memory notes, or account data may be exposed.
  A leaked service key exposes all admin data.
- Existing control: Admin and bootstrap data stay server-side. Secret key is
  not prefixed for client use. Server comments say "server only." The Step 06
  API wrapper returns generic error envelopes, limits JSON bodies to 1 MiB,
  and redacts secret, token, prompt, and content log fields; backend tests check
  these rules.
- Required: Scope local data by user or clear it on account switch/sign-out.
  Add a clear-all local data action and a clear privacy notice. Add CSP and
  basic security headers. Enforce local or private model URL only. Never log
  prompts or keys. Verify vendor speech behavior before enabling voice.
- Gap: Per-user local data, clear-all action, security headers, live log and
  retention review.

### TM-04 Insecure file uploads

Severity: Low now; High when uploads are added

- Threat: Malicious file, wrong content type, path traversal, script in an HTML
  or SVG preview, huge file, storage flood, malware, or public object URL.
- Current exposure: Signed-in users can upload files to `/api/attachments`.
  The server allowlists types, checks magic bytes, caps size at 10 MiB, hashes
  stored bytes, and keeps objects private. Downloads use attachment
  disposition. Default malware scanning is `not_configured`. Live storage is
  a local directory because the new table and bucket are not on the live
  project. The composer picker still offers some types the server rejects.
  Extracted text can enter the user chat turn as untrusted data. Image
  previews stay in memory. Server transcription still returns 503.
- Impact: Uploaded bytes now leave the browser. Remaining risk includes
  unscanned malware, disk exposure of unencrypted local files, and prompt
  injection from extracted text if wrapping is bypassed.
- Existing control: Sign-in on every attachment route. Server type and size
  checks. SHA-256. Private store. Owner isolation. Retention on access.
  Delete. Untrusted wrapping of extracted text. Image previews stay
  memory-only.
- Required remaining controls: apply the live private bucket; configure a
  real malware scanner; add a per-user quota and background retention; never
  run uploaded code; never trust file names as instructions.
- Gap: Live Supabase object storage, a real scanner, and a per-user quota
  are not in place. Local files are not encrypted.

### TM-05 Tenant isolation

Severity: High for the server chat path

- Threat: One signed-in user reads or changes another user's chats, role, plan,
  or admin data.
- Current exposure: Chat reads and writes use server-only service-role calls.
  Routes verify the Supabase user, tenant membership, tenant filter and
  `created_by`; the snapshot RPC repeats membership and ownership checks. SQL
  isolation fixtures exist, but the live test must run after migration deploy.
- Impact: A missing route filter or compromised server secret could expose
  tenant chat data. Service-role calls bypass RLS, so route checks are critical.
- Existing control: DB triggers protect the Super Admin. Only the service role
  can write admin tables. `user_roles` and `user_plans` read own row only.
  Admin APIs check role server-side. `app_control` is public by design.
- Required: Run tenant isolation and snapshot ownership tests in the linked
  project. Never accept a user id from the client for authorization. Test that
  a normal user gets 403 from every admin route. Add an admin audit log.
- Gap: Live tenant test and account-deletion cleanup verification.

### TM-06 Model supply chain

Severity: High

- Threat: A changed model tag, poisoned adapter, wrong license, tampered
download, hidden hosted provider, or bad training data enters serving.
- Current exposure: Local Ollama has `qwen2.5:1.5b` (986,061,892 bytes,
measured in the audit). The Step 08 feasibility manifest records its installed
digest (`65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b`),
quantization, license notes, and candidate licenses for borrowed open-weight
models. The repo still has no signature or checksum for the planned fine-tune
base, which was not downloaded. `docs/MODEL.md` states Apache-2.0 for `qwen2.5:1.5b` and the planned
`Qwen2.5-7B-Instruct`. It rejects Qwen2.5-3B for its non-commercial license.
Hosted provider code was removed in Step 06, and the gateway blocks remote
`OLLAMA_BASE_URL` values before fetch. The Colab script pins package names and
versions in the notebook/script, but there is no Python lockfile with hashes.
Training scripts use licensed sources, but excluded sources and a placeholder
in the user CSV remain open.
- Impact: Wrong, unsafe, or non-compliant model serves users. A malicious
model or adapter can produce bad output. A hosted redirect can leak prompts.
Bad data can teach wrong answers or include personal text.
- Existing control: `resolveProvider()` is hard-coded to Ollama. Serving docs
ban third-party AI APIs. Data source list has licenses. Build report records
source counts. The model is local on loopback. The Step 06 gateway blocks
non-loopback URLs before fetch; hosted provider branches were removed; tests
check the local-only behavior. Readiness also fails closed for a remote URL.
- Required: Record model name, source, license, file hash/digest, and date for
every served model and adapter. Pin the Ollama model by digest, not only by
moving tag. Verify checksums before load. Keep an approved model list and
rollback copy. Review license and provenance before release. Add Python
dependency hashes. Do not use model-written data.
- Gap: Model digest, hash checks, lockfile. Local-only URL guard and test are
in place.

### TM-07 Secrets

Severity: High

- Threat: Secret key leak through client bundle, logs, screenshots, error
messages, a committed `.env.local`, a script run, or a shared machine.
- Current exposure: `.env.local` holds the Supabase URL, publishable key, and
  secret key. The secret key is used by admin routes, chat maintenance check,
  bootstrap, account delete, and `scripts/setup-super-admin.mjs`. The repo has
  no Git history. README says `.env.local` is git-ignored, but ignore rules are
  not enforced by a repository. No secret scan or CI check was found. All API
  routes now return generic error envelopes. Backend config stores only a
  `secretKeyConfigured` boolean, and structured logs redact secret and token
  fields; backend tests check these rules. A full live-log and client-bundle
  secret audit was still not run in this check.
- Impact: Full Admin API access: list users, change roles/plans, ban users,
change model and control rows. Publishable key exposure is lower risk but can
be abused with public Supabase endpoints.
- Existing control: Secret access is in `src/lib/supabase/env.ts` and admin
  client module, server-side. No `NEXT_PUBLIC_` prefix for the secret. Super
  Admin triggers add a second guard. The Step 06 logger redacts secret, token,
  password, authorization, cookie, and API key fields. Backend tests verify
  config and error output do not echo the secret.
- Required: Never commit `.env.local`. Add secret scanning to CI. Keep dev and
production keys separate. Restrict who can run admin scripts. Never paste
keys in chat, docs, or screenshots. Rotate the key at once on suspected leak.
Review client bundle for secret strings before release. Keep a short key
rotation procedure.
- Gap: Secret scan, Git ignore enforcement, rotation runbook.

### TM-08 Abuse

Severity: Medium

- Threat: Signed-in user floods chat or model requests, sends huge history or
body, opens many streams, scrapes the model, or abuses signup/email sending.
- Current exposure: The chat route enforces a 1 MiB JSON body cap, but has no
  per-user rate limit. It accepts unbounded history and memory arrays.
  `maxDuration = 120` allows a long stream per request. Local Ollama has no
  auth and limited host resources. The signup page checks `signupEnabled` in
  the browser before calling `auth.signUp`; the repo has no server-side signup
  block. Maintenance is checked only in the chat route. Plans exist as data,
  but no quota or plan enforcement was found. The server transcribe route is
  disabled. Public control reads are open by design.
- Impact: Local model or host exhaustion, slow chat for other users, higher
resource use, unwanted signups when the flag is off, or service outage.
- Existing control: Auth is required for chat. Maintenance can stop chat.
  Voice and attachment flags hide UI controls. Server transcribe has a 12 MB
  audio cap when enabled. JSON routes enforce a 1 MiB body cap and return 413.
- Required: Server-side history count, memory count, and field length caps.
  Per-user rate limits and concurrent stream limits. Use 429 with clear errors.
  Enforce maintenance and signup flags on the server. Add quotas only with a
  real plan model, not a UI label. Use host/proxy limits as a backstop. Add
  abuse tests with a test account. Do not claim plan limits until they are
  enforced.
- Gap: Rate limits, history/memory/field caps, server signup flag, plan
  enforcement. The JSON body cap is in place.

### TM-09 Agent misuse

Severity: Low now (no agent); High when built

- Threat: Model text triggers a tool with too much access. Examples: deleting
files, sending messages, changing account or role, spending money, reading
private data, or leaking secrets through a tool call.
- Current exposure: No agent loop, tool registry, sandbox, or approval flow
exists. The model only returns text. This is the main reason current prompt
injection impact is limited.
- Impact: None today. Later, unsafe actions can cause data loss, privacy
breach, or external side effects.
- Existing control: Not built. ADR-005 sets the future boundary: separate
agent service, no Supabase secret key, scoped tools, sandbox, approval, audit,
and verification.
- Required: Keep agents out of the MVP. If built later, define tool schemas
and prohibited actions first. Use least-privilege, short-lived credentials.
Require approval for write or external actions. Log every plan and tool call.
Add a kill switch and a verification step. Run injection tests against every
tool. Never grant permission because model text asks for it.
- Gap: All agent controls are future work.

## 5. Privacy baseline

### 5.1 Principles

- Collect only what the MVP needs: account identity and admin control data.
- Keep chat content in the browser in the MVP. Do not add server chat storage
  without RLS tests and a retention rule.
- Do not train on user chats automatically. The only user rows in training are
  the owner's `data/my_examples.csv`.
- Tell users where data lives, who can see it, and how to delete it.
- Do not claim a legal standard or certification that has not been reviewed.

### 5.2 Retention requirements

No automatic expiry was found for browser chat, memory, feedback, or training
files. The table above records current retention. Requirements:

- R-01: Define the retention period for server chat data before that data is
  stored. Record the owner and approval date. Do not invent a period now.
- R-02: Browser chats and memory stay until the user deletes them, clears site
  data, or deletes the local profile. Provide a clear-all action and state
  this limit in the UI.
- R-03: Account delete removes the auth user and linked user rows. It must
  also clear that user's browser data, or clearly tell the user that local
  data remains. Current gap: it does not clear `localStorage`.
- R-04: Future server chat rows must delete when the user deletes the
  conversation or account. Backups must follow the approved retention policy.
- R-05: Do not keep prompt or reply bodies in logs. Define log retention and
  review it before public release. Chat telemetry stores allowlisted metrics
  only. See `docs/OBSERVABILITY.md`.
- R-06: Keep training data only while it is needed for an approved build.
  Record license, source, and removal requests. Rebuild artifacts after a
  removal; do not patch answers by hand.
- R-07: Voice audio is transient in the current app. The server route is off.
  If enabled, define retention and require a local-only endpoint.
- R-08: Backups for Supabase and host disk were not verified. Define backup
  scope, retention, encryption, and restore test before release.

### 5.3 Deletion requirements

- User can delete one conversation, one memory note, or all memory notes now.
- Add a clear-all local data action before public release.
- On sign-out, warn if local chat data stays, or clear it by user choice.
- On account delete: delete auth user, roles, plan, and future chat rows.
  Revoke sessions (sign out all devices). Clear local browser data for that
  user. Confirm both server and browser steps on screen.
- Keep the protected Super Admin guard. Do not weaken DB triggers for tests.
- Deletion runbook for an operator: use Supabase dashboard only with owner
  approval; record what was deleted; do not copy user chats to a ticket.

### 5.4 Consent and notice

- Current: no privacy notice or consent checkbox was found on the signup page.
  Memory notes are added by explicit user action. Voice starts only on mic
  click. Attachment selection is explicit.
- Before public release, show a short privacy notice and terms link. It must
  state: account data goes to Supabase; chats and memory stay in this browser;
  prompts go to the self-hosted model; browser speech may use the browser
  vendor's speech service; admins can see account list and plan, not local
  chats; account delete does not erase browser data unless cleared.
- Add a separate, recorded consent before using any user chat or user file for
  model training. Current app does not use chats for training.
- Use cookies only for essential auth by default. Add consent controls before
  any analytics, ads, or non-essential tracker is added. Do not add trackers in
  the MVP.
- For training data with personal text, record the source license and a
  lawful basis or permission before release or redistribution.

### 5.5 Encryption and key management

- In transit: production needs HTTPS/TLS for app and Supabase. Local Ollama
  uses HTTP on loopback only. Any remote model gateway needs TLS and auth.
- At rest: browser `localStorage` is plaintext. Supabase managed encryption
  and backups were not verified. `.env.local` and training files are plaintext
  on disk. Keep OS account access limited.
- Required: no passwords or server secrets in `localStorage` or cookies the app
  reads as a secret. Supabase session cookies are managed by `@supabase/ssr`.
- Required: do not build custom browser encryption or claim that local chats
  are encrypted. If server chat storage is added, use Supabase access control
  and at-rest encryption, and verify the provider's setting.
- Keys: one server-side secret key per environment. Rotate on staff change or
  suspected leak. Never log secrets. Store OAuth and SMTP secrets in Supabase,
  not in app code. Never put a hosted AI key in the project.
- Data minimization: do not add analytics, fingerprinting, or prompt logging.

## 6. Incident response baseline

There is no security team, paging tool, or incident log in the repo today.
The owner / Super Admin is the incident lead until a named backup exists.
Record the lead and backup in the private operations notes before release.
No response time is promised until the owner approves one.

### 6.1 Severity

| Severity | Examples | First action |
| --- | --- | --- |
| S1 Critical | Secret key leak; admin account takeover; private chat exposure; prompts sent to a hosted AI service; destructive agent action | Contain at once. Rotate keys. Stop affected service. Notify owner. |
| S2 High | Auth outage; RLS bypass; model abuse that blocks users; bad model or adapter release; public upload abuse | Stop the path. Roll back. Limit access. Investigate. |
| S3 Medium | Single feature data bug; wrong privacy text; non-secret config error | Fix in normal work. Record and test. |

### 6.2 Response steps

1. Detect and record: date/time, reporter, affected area, first evidence.
2. Triage: set severity and incident lead. Do not paste secrets or full
   private prompts in chat or tickets.
3. Contain: use the playbooks below. Prefer fail-closed actions.
4. Preserve evidence: copy relevant logs and admin rows without secrets. Do
   not delete evidence before review.
5. Fix and recover: patch, redeploy from a known good build, test with a test
   account, restore service.
6. Notify: tell the owner and affected users as required by the approved
   policy and law. Legal review decides the text.
7. Review: write a short timeline, impact, root cause, and one regression
   test. Add the test before closing.

### 6.3 Playbooks

- Secret key leak: rotate `SUPABASE_SECRET_KEY` in Supabase and on the host.
  Restart the app and scripts. Review admin actions and auth users. Sign out
  all sessions if needed. Check that `.env.local` is not in any commit or log.
- Admin takeover or bad admin change: turn on maintenance mode, rotate keys,
  review `user_roles`, `user_plans`, `ai_models`, `app_control`. Do not run
  destructive SQL on the protected Super Admin. Restore rows from evidence.
- Local chat leak or XSS: take the UI offline or block the route. Rotate the
  hidden path if known. Tell users to clear site data. Sign out all devices.
  Fix rendering, add CSP, and add a regression test.
- Hosted AI leak: stop chat, set maintenance, confirm `resolveProvider()` is
  local, check `OLLAMA_BASE_URL`, check `/api/transcribe` returns 503, and
  remove any hosted key. Treat prompts as exposed and notify users.
- Bad model or adapter release: switch back to the last approved model. Remove
  the bad artifact. Verify digest and license. Re-run the fixed probe set.
- Abuse or signup abuse: add a temporary block at the host/proxy, ban the
  account with the admin panel, set maintenance or signup flags. Add server
  limits and a test.
- Agent incident (future): use the agent kill switch. Stop the worker. Revoke
  scoped credentials. Audit tool calls. Keep basic chat offline only if
  needed.
- Data deletion request: complete account delete, clear local browser data,
  confirm sessions are gone, and record the action without keeping chat text.

### 6.4 Incident record fields

ID, date/time, severity, reporter, lead, affected users, data classes
affected, detection source, actions with times, evidence location, key
rotations, user notice, root cause, and follow-up test.

## 7. Security requirements and release blockers

These come from the threat register. They do not change code in this step.

| ID | Requirement | Status now |
| --- | --- | --- |
| SEC-01 | Scope local browser data by user or clear it on account switch and sign-out. | Gap |
| SEC-02 | Add a clear-all local data action and a clear notice that account delete does not erase browser chats. | Gap |
| SEC-03 | Add a server body cap, history/memory caps, and per-user rate limit to chat. | Gap |
| SEC-04 | Enforce maintenance and signup flags on the server. | Gap (signup is UI-only; maintenance is chat-only) |
| SEC-05 | Add live RLS tests and route tests for signed-out, normal user, and Super Admin. | Gap |
| SEC-06 | Add a local-only provider test and remove or guard dormant hosted provider code. | Addressed in Steps 06–07: hosted code removed; gateway and local adapter reject non-loopback URLs; backend and adapter tests cover it |
| SEC-07 | Add model digest, source, license, and adapter checksum to the release record. | Gap |
| SEC-08 | Add a secret scan and Git ignore baseline before any commit. | Gap |
| SEC-09 | Add CSP and basic security headers, and keep HTML previews sandboxed. | Gap / needs check |
| SEC-10 | Keep `/api/transcribe` disabled until a local-only endpoint is approved. | Current (returns 503) |
| SEC-11 | Add admin action audit logging. | Gap |
| SEC-12 | Verify live Auth settings (OTP/SMTP, limits, session) and set the owner password. | Not verified |
| SEC-13 | Add automated tests for protected-account delete, ban, role, and email-change guards. | Gap (triggers exist; live checks were recorded earlier) |
| SEC-14 | Add a privacy notice and explicit consent for voice and any training use of user content. | Gap |
| SEC-15 | Add an incident contact, private runbook, and key rotation check. | Gap |
| SEC-16 | Keep third-party AI inference and agent APIs out of production and tests. | Current (provider is Ollama; transcribe off) |

## 8. Verification criteria and step result

Pre-stated checks for this document step:

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| AC-01 | Covers all nine threat areas: account takeover, prompt injection, data leakage, insecure file uploads, tenant isolation, model supply chain, secrets, abuse, agent misuse. | Python structure check | All nine `TM-01` to `TM-09` sections exist. |
| AC-02 | Defines data classification, retention, deletion, consent, encryption, and incident response. | Structure check | All required headings and terms exist. |
| AC-03 | Current claims cite code or repo facts and do not invent numbers. | Manual review | No new count, price, availability, or duration is presented as fact. |
| AC-04 | No third-party AI inference or agent API is added. | Source review | No code change; provider stays local Ollama; transcribe stays off. |
| AC-05 | Existing checks still pass. | `npx tsc --noEmit`; `npm run build` | Both exit 0. |
| AC-06 | No code, config, or data file changed. | File review | Only docs are added or changed. |

Step outcomes are recorded in the Step 04 final report. Results at the time of
this file write: AC-01 and AC-02 checked by Python structure check; AC-03 and
AC-04 by review; AC-05 by typecheck and build; AC-06 by the set of files
written. No runtime security test ran.

## 9. Known limitations

- Source review only. No penetration test, fuzzing, browser check, live
  Supabase query, log review, or backup restore test.
- RLS policies were read from migrations, not tested on live objects.
- Server and Supabase log content and retention were not audited.
- Supabase at-rest encryption and backups were not verified.
- Browser Web Speech vendor behavior was not checked.
- Training data licenses and personal-data content were not legally reviewed.
- `README.md` and `docs/API.md` are still stale; auth/API docs were not changed.

## 10. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU, model inference, or external scan service: not used.
- New dependencies: none.
- New file in this step: `docs/THREAT_MODEL.md` only.
- Wall-clock time was not measured. No duration is claimed.

## 11. Next-prompt readiness

Step 05 in the master plan is “Monorepo and engineering foundations”. It can
use the release blockers above to add lint, typecheck, tests, secret checks,
and CI gates.

Before public release, close at least SEC-01 to SEC-09 and SEC-11 to SEC-15.
Start with Git baseline, workflow tests, local data isolation, request limits,
server flag checks, live RLS tests, and secret scanning.
