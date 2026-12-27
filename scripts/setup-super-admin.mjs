// RIKE-AI: create (or repair) the protected Super Admin account.
//
// Usage:  node scripts/setup-super-admin.mjs
//
// Needs SUPABASE_SECRET_KEY in .env.local (server-only secret key).
// Safe to run more than once:
//   - creates rizooanmon@gmail.com with email confirmed and NO password
//     (the owner sets the password on first login through "Forgot password"),
//   - gives it the protected super_admin role in public.user_roles.
// It never changes an existing password.
//
// The database triggers in supabase/migrations/20261227134500_super_admin_roles.sql
// block deleting, banning, changing the email of, or demoting this account.

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const SUPER_ADMIN_EMAIL = "rizooanmon@gmail.com";

function loadEnvLocal() {
  const file = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    if (!(match[1] in process.env)) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (!url || !secret) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.");
  process.exit(1);
}

const admin = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUser(email) {
  let page = 1;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => u.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) return null;
    page += 1;
  }
}

const email = SUPER_ADMIN_EMAIL.toLowerCase();
let user = await findUser(email);

if (!user) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: "Super Admin" },
  });
  if (error) {
    console.error("Could not create the Super Admin user:", error.message);
    process.exit(1);
  }
  user = data.user;
  console.log("Created auth user:", email, "id:", user.id);
} else {
  if (!user.email_confirmed_at) {
    const { error } = await admin.auth.admin.updateUserById(user.id, { email_confirm: true });
    if (error) {
      console.error("Could not confirm the Super Admin email:", error.message);
      process.exit(1);
    }
  }
  console.log("Auth user already exists:", email, "id:", user.id);
}

const { data: roleRow, error: roleError } = await admin
  .from("user_roles")
  .upsert({ user_id: user.id, role: "super_admin", is_protected: true }, { onConflict: "user_id" })
  .select("user_id, role, is_protected")
  .single();

if (roleError) {
  console.error("Could not set the super_admin role:", roleError.message);
  process.exit(1);
}

console.log("Role saved:", JSON.stringify(roleRow));
console.log("Done. The account has no password: use Forgot password on /login to set it.");
