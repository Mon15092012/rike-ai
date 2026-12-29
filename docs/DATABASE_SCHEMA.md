# Supabase data schema

Status: tenant data foundation with chat persistence, user preferences/memory,
and attachment metadata migrations. Conversations and messages use same-origin
authenticated handlers. Preference and memory APIs plus browser storage exist;
deployment behavior must account for the documented storage fallback.
The accessibility preference columns are added by
`supabase/migrations/20261229020000_accessibility_preferences.sql`; apply this
migration before deploying persistent accessibility settings.

## Tables and ownership

| Table | Purpose | Access |
| --- | --- | --- |
| `profiles` | User-editable display metadata keyed to `auth.users` | Authenticated user can read/write only their row |
| `user_roles` | Global application role and protected Super Admin state | User can read own role; trusted server writes; protected-role triggers |
| `plans`, `user_plans`, `ai_models` | Plan assignment and model catalog | Authenticated reads are policy-filtered; trusted server writes |
| `app_control` | Singleton maintenance, signup, feature limits and announcement configuration | Public read for intended control flags; trusted server writes |
| `tenants`, `tenant_memberships` | Tenant boundary and membership/role records | Members can read tenant; users can read their memberships. Membership administration is service-side |
| `app_sessions` | Non-secret session/device labels, expiry, last seen, revocation | User can manage only their own sessions in a tenant they belong to |
| `conversations`, `messages` | Chat metadata and message text, with per-tenant composite keys; `messages.feedback` stores `up`, `down`, or null | Owner-scoped RLS through `created_by`; server routes also filter by tenant and owner |
| `attachment_metadata` | Storage object key, original name, media type, byte count, optional SHA-256 | Owner-scoped through its message and conversation |
| `user_preferences` | Per-user language, theme, display name, reply style, model slug, and accessibility options | Authenticated user can access only their row |
| `user_memory_records` | Explicit user-entered memory, consent, provenance, and sensitive-category basis | Authenticated user can access only their records |
| `user_attachments` | User-owned private object metadata, hash, extraction and scan status | Authenticated user can access only their rows; bytes stay in private storage |
| `model_versions` | Model slug/version/provider and non-secret metadata | Authenticated read; service-role write |
| `usage_events` | Unit counts and historical model/conversation/message references | Tenant members can read; service-role write |
| `audit_events` | Administrative/security action metadata | Service-role only |

Every tenant-owned row carries `tenant_id`. Composite primary/foreign keys keep
messages and attachments attached to a parent in the same tenant. RLS checks
membership through `has_tenant_membership()`. The new owner-scoping migration
is intended to prevent one tenant member from reading or changing another
owner's conversation, messages, feedback, or message attachment metadata
through direct authenticated table access. The migration is present in this
repository but was not applied to or verified against the linked project in
this step. The helper is `SECURITY DEFINER`
with an empty search path and explicit schema references to avoid policy
recursion and search-path substitution. `auth.uid()` is evaluated as a scalar
subquery for policy caching. Membership changes and all audit/usage writes must
go through trusted server code using the service role; never ship that key to a
browser.

The original core migration did not backfill tenants. The persistence migration
now creates one personal tenant for each account without a membership and
provisions that tenant for new accounts. The conversation management migration
adds reversible archive state, trigram search indexes, and a service-only,
tenant-and-owner-scoped search function. Users can belong to multiple tenants;
a client-supplied tenant ID remains a selector, not proof of access. Auth user
records and auth tokens remain owned by Supabase Auth; `app_sessions` is
optional non-secret application metadata and does not replace Auth sessions.

## Data handling and constraints

- Supabase Auth owns passwords and credential tokens. `app_sessions` stores no
  access token, refresh token, cookie, API key, or provider secret.
- Store attachment bytes in a **private Supabase Storage bucket** or the
  configured private server-side fallback. Tables store metadata, hashes and
  object keys, not raw bytes in Postgres.
- Message text is personal data. Restrict access, set retention/deletion rules,
  and avoid copying message bodies, secrets, or file contents into audit details.
- Usage events retain counts after conversation/message deletion; those IDs are
  historical references and intentionally have no FK. A tenant membership FK
  still guards tenant/user attribution.
- Audit records are service-role only and append-only by application convention.
  Use controlled server functions for insertion and do not grant end-user table
  access. Add a database trigger if hard append-only enforcement is required.
- Checks constrain roles/statuses, sizes, counts, names and version uniqueness;
  indexes cover membership lookup, recent conversations/messages, attachment
  lookup, and time-bounded usage/audit queries.
- `messages.feedback` is constrained to `up`, `down`, or null and is scoped with
  its tenant- and owner-protected message row.

## Migration workflow

Migration files include `supabase/migrations/20261227170000_core_tenant_data.sql`,
`supabase/migrations/20261227180000_conversation_persistence.sql`,
`supabase/migrations/20261227200000_conversation_management.sql`,
`20261228010000_persistent_memory.sql`, `20261228020000_attachment_pipeline.sql`,
and `20261229010000_owner_scoped_conversation_rls.sql`.
The timestamp prefix gives deterministic ordering. Keep committed migrations
immutable after deployment; create a new forward migration for later changes.

1. Review SQL and run `node scripts/check-schema-contract.mjs`,
   `node scripts/check-memory-schema-contract.mjs`, and
   `node scripts/check-attachment-schema-contract.mjs`.
2. Validate against local Supabase when available: `npx supabase start`, then
   `npx supabase db reset` (this resets the **local** database and replays all
   migrations; do not use against production).
3. For the linked project, inspect and execute each migration in the Supabase
   Dashboard SQL Editor in the desktop app browser, then verify tables, indexes,
   functions, grants, tenant provisioning and policies. The core and chat
   persistence migrations were executed through SQL Editor for the earlier step.
   The conversation management migration was applied and its search indexes,
   function signature, grants, and bounded no-hit query were checked there.
   SQL Editor execution does not itself register a CLI migration ledger entry;
   reconcile that intentionally if the team later adopts `supabase db push`.
4. Record the deployed migration version and verify RLS with two distinct test
   users/tenants before wiring the app to these tables.
5. Apply `20261229010000_owner_scoped_conversation_rls.sql` through the approved
   deployment workflow, then run the same-tenant owner-isolation SQL test. Do
   not represent the owner restriction as active on a deployment until it is
   confirmed there.

## Backup and restore considerations

- Supabase Auth, Postgres, and Storage are separate data surfaces. A database
  backup alone does not preserve uploaded object bytes. Include the private
  `rike-attachments` bucket or configured private local attachment store in
  the backup and restore plan.
- Confirm the linked Supabase project's actual backup/PITR entitlements and
  settings in its dashboard. Repository migrations cannot enable or prove a
  managed backup service. No backup cadence, RPO, RTO, or retention duration is
  claimed here; the operator must set those before production based on data and
  recovery needs.
- Before production writes, record a baseline backup and rehearse restoration
  into an isolated staging project. Verify auth-user references, tenant
  membership, conversations/messages, settings/memory, attachment metadata,
  and corresponding storage objects after restore.
- Keep migrations forward-only after deployment. Before a destructive schema
  operation, limit writes, take and verify a backup, preserve required exports,
  and prepare a tested recovery path. Prefer an additive forward fix.
- Define user deletion and retention behavior across Auth, Postgres, Storage,
  logs, and backups. A row deletion does not necessarily erase data already
  present in retained backups; disclose and implement the approved policy.

## Rollback and recovery

The persistence migration adds columns, an index, a signup trigger and an RPC;
it also creates a personal tenant for existing users who had no membership.
Prefer a forward fix. For an application rollback, switch the app back to its
previous release and leave the additive database objects in place. If database
rollback is required, first stop writes and take/verify a backup. Export active
and inactive message versions and tenant rows, review dependencies, then remove
the trigger/functions and indexes in a separately reviewed rollback migration.
The archive state uses an existing column and should be exported before rollback.
Do not delete personal tenant rows or migration history as an implicit rollback.
The original core data tables are not part of that rollback.

## Cost/resource record

No new paid service, AI inference endpoint, package, or persistent runtime was
introduced. Migration and docs are repository artifacts. Supabase storage,
database usage, and any backup cost depend on the linked project plan/usage and
were not measured here; no price or capacity claim is made. The SQL Editor
deployment outcome must be captured in the end-of-step report.
