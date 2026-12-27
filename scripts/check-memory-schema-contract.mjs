import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migrationPath = resolve("supabase/migrations/20261228010000_persistent_memory.sql");
const sql = readFileSync(migrationPath, "utf8").toLowerCase();
const expectedTables = ["user_preferences", "user_memory_records"];
const failures = [];

for (const table of expectedTables) {
  if (!sql.includes(`create table if not exists public.${table} (`)) {
    failures.push(`missing table: ${table}`);
  }
  if (!sql.includes(`alter table public.${table} enable row level security`)) {
    failures.push(`RLS not enabled: ${table}`);
  }
}

for (const required of [
  "user_id uuid primary key references auth.users (id) on delete cascade",
  "user_id uuid not null references auth.users (id) on delete cascade",
  "provenance_source text not null check (provenance_source in ('user_entered', 'legacy_local_note'))",
  "consent boolean not null",
  "sensitive_category text not null default 'none'",
  "lawful_basis text not null default ''",
  "user_id = (select auth.uid())",
]) {
  if (!sql.includes(required)) failures.push(`missing contract: ${required}`);
}

if (/\b(access_token|refresh_token|api_key|secret_value|bytea)\b/i.test(sql)) {
  failures.push("migration contains a forbidden credential or raw-file column marker");
}

if (failures.length) {
  console.error(`Memory schema contract failed (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(
    `Memory schema contract passed: ${expectedTables.length} tables have RLS and user-owned keys.`,
  );
}
