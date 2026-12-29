import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migrationPath = resolve("supabase/migrations/20261227170000_core_tenant_data.sql");
const sql = readFileSync(migrationPath, "utf8").toLowerCase();
const persistencePath = resolve("supabase/migrations/20261227180000_conversation_persistence.sql");
const persistenceSql = readFileSync(persistencePath, "utf8").toLowerCase();
const managementSql = readFileSync(
  resolve("supabase/migrations/20261227200000_conversation_management.sql"),
  "utf8",
).toLowerCase();
const ownerRlsSql = readFileSync(
  resolve("supabase/migrations/20261229010000_owner_scoped_conversation_rls.sql"),
  "utf8",
).toLowerCase();
const tenantTestSql = readFileSync(
  resolve("supabase/tests/tenant_isolation.test.sql"),
  "utf8",
).toLowerCase();
const expectedTables = [
  "profiles",
  "tenants",
  "tenant_memberships",
  "app_sessions",
  "conversations",
  "messages",
  "attachment_metadata",
  "model_versions",
  "usage_events",
  "audit_events",
];
const failures = [];

for (const table of expectedTables) {
  if (!sql.includes(`create table if not exists public.${table} (`))
    failures.push(`missing table: ${table}`);
  if (!sql.includes(`alter table public.${table} enable row level security`))
    failures.push(`RLS not enabled: ${table}`);
}

for (const required of [
  "primary key (tenant_id, id)",
  "foreign key (tenant_id, conversation_id) references public.conversations (tenant_id, id)",
  "foreign key (tenant_id, message_id) references public.messages (tenant_id, id)",
  "create or replace function public.has_tenant_membership",
  "grant all on public.profiles, public.tenants, public.tenant_memberships, public.app_sessions,",
  "attachment_metadata is 'metadata and storage object key only.",
  "app_sessions is 'application session metadata only;",
]) {
  if (!sql.includes(required)) failures.push(`missing contract: ${required}`);
}

for (const required of [
  "create index if not exists conversations_title_trgm_idx",
  "create index if not exists conversations_owner_archive_order_idx",
  "create index if not exists messages_active_content_trgm_idx",
  "create or replace function public.search_conversations",
  "c.created_by = p_user_id",
  "m.tenant_id = c.tenant_id",
  "to service_role",
]) {
  if (!managementSql.includes(required)) failures.push(`missing management contract: ${required}`);
}

for (const required of [
  "create policy conversations_owner_access",
  "created_by = (select auth.uid())",
  "create policy messages_owner_access",
  "create policy attachments_owner_access",
  "public.has_tenant_membership(c.tenant_id)",
]) {
  if (!ownerRlsSql.includes(required)) failures.push(`missing owner RLS contract: ${required}`);
}

for (const required of [
  "select extensions.plan(22)",
  "tenant c sees its shared tenant",
  "tenant member cannot read another owner conversation",
  "tenant member cannot read another owner messages or feedback",
]) {
  if (!tenantTestSql.includes(required))
    failures.push(`missing tenant isolation test: ${required}`);
}

for (const required of [
  "create trigger provision_personal_tenant_after_signup",
  "create or replace function public.save_conversation_snapshot",
  "current_revision <> p_expected_revision",
  "current_hash = snapshot_hash",
  "update public.messages set is_active = false",
  "to service_role",
]) {
  if (!persistenceSql.includes(required))
    failures.push(`missing persistence contract: ${required}`);
}

if (
  /\b(access_token|refresh_token|api_key|secret_value|bytea)\b/i.test(`${sql}\n${persistenceSql}`)
) {
  failures.push("migration contains a forbidden credential or raw-file column marker");
}

if (failures.length) {
  console.error(`Schema contract failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(
    `Schema contract passed: ${expectedTables.length} base tables have RLS; tenant keys, metadata-only storage, durable snapshots, and indexed conversation search checks are present.`,
  );
}
