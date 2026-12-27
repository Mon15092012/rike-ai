import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function read(path) {
  return readFileSync(path, "utf8");
}

const signedInRoutes = [
  "src/app/api/chat/stream/route.ts",
  "src/app/api/attachments/route.ts",
  "src/app/api/attachments/[id]/route.ts",
  "src/app/api/attachments/[id]/content/route.ts",
  "src/app/api/memory/route.ts",
  "src/app/api/memory/[id]/route.ts",
  "src/app/api/settings/route.ts",
  "src/app/api/bootstrap/route.ts",
  "src/app/api/transcribe/route.ts",
];

const adminRoutes = [
  "src/app/api/admin/overview/route.ts",
  "src/app/api/admin/users/route.ts",
  "src/app/api/admin/models/route.ts",
  "src/app/api/admin/plans/route.ts",
  "src/app/api/admin/control/route.ts",
  "src/app/api/admin/telemetry/route.ts",
];

const conversationRoutes = [
  "src/app/api/v1/conversations/route.ts",
  "src/app/api/v1/conversations/[conversationId]/route.ts",
  "src/app/api/v1/conversations/[conversationId]/messages/route.ts",
  "src/app/api/v1/tenants/current/route.ts",
];

test("signed-in API routes call getSignedInUser", () => {
  for (const route of signedInRoutes) {
    assert.match(read(route), /getSignedInUser\(/, route);
  }
  assert.match(read("src/app/api/account/delete/route.ts"), /auth\.getUser\(/);
});

test("admin API routes call requireSuperAdmin", () => {
  for (const route of adminRoutes) {
    assert.match(read(route), /requireSuperAdmin\(/, route);
  }
});

test("conversation API routes require a signed-in context", () => {
  for (const route of conversationRoutes) {
    const source = read(route);
    assert.match(source, /requireConversationContext\(|getCurrentTenant\(/, route);
  }
  assert.match(read("src/lib/conversations/server.ts"), /auth\.getUser\(/);
});

test("live chat provider stays local Ollama", () => {
  const provider = read("src/lib/ai/provider.ts");
  assert.match(provider, /kind: "ollama"/);
  assert.doesNotMatch(provider, /OPENAI_API_KEY|GROQ_API_KEY|GEMINI_API_KEY/);
  const chat = read("src/app/api/chat/stream/route.ts");
  assert.match(chat, /resolveProvider\(/);
});

test("secret key is not a public env name", () => {
  const env = read("src/lib/supabase/env.ts");
  const example = read(".env.example");
  assert.match(env, /SUPABASE_SECRET_KEY/);
  assert.doesNotMatch(env, /NEXT_PUBLIC_SUPABASE_SECRET/);
  assert.doesNotMatch(example, /NEXT_PUBLIC_.*SECRET/);
  assert.match(read(".gitignore"), /\.env\*/);
});

test("unsigned API paths are rejected by the session proxy", () => {
  const proxy = read("src/lib/supabase/proxy.ts");
  assert.match(proxy, /pathname\.startsWith\("\/api\/"\)/);
  assert.match(
    proxy,
    /!signedIn && pathname\.startsWith\("\/api\/"\) && !isPublicPath\(pathname\)/,
  );
  assert.match(proxy, /!isPublicPath\(pathname\)/);
  assert.match(proxy, /Sign in required/);
  assert.match(proxy, /\/api\/public-control/);
  assert.match(proxy, /\/api\/health/);
  assert.match(proxy, /\/api\/ready/);
});
