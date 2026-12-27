import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migrationPath = resolve("supabase/migrations/20261228020000_attachment_pipeline.sql");
const sql = readFileSync(migrationPath, "utf8").toLowerCase();
const failures = [];

for (const required of [
  "create table if not exists public.user_attachments (",
  "alter table public.user_attachments enable row level security",
  "user_id uuid not null references auth.users (id) on delete cascade",
  "sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$')",
  "scan_status text not null check (scan_status in ('not_configured', 'clean', 'blocked'))",
  "user_id = (select auth.uid())",
  "insert into storage.buckets (id, name, public)",
  "'rike-attachments', 'rike-attachments', false",
]) {
  if (!sql.includes(required)) failures.push(`missing contract: ${required}`);
}

if (/\b(access_token|refresh_token|api_key|secret_value|bytea)\b/i.test(sql)) {
  failures.push("migration contains a forbidden credential or raw-file column marker");
}

if (failures.length) {
  console.error(
    `Attachment schema contract failed (${failures.length}):\n- ${failures.join("\n- ")}`,
  );
  process.exitCode = 1;
} else {
  console.log("Attachment schema contract passed: 1 table has RLS and a private bucket.");
}
