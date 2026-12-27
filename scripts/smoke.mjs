const baseUrl = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

async function check(name, path, expected, init = { redirect: "manual" }) {
  const response = await fetch(`${baseUrl}${path}`, init);
  const ok = expected.includes(response.status);
  console.log(`${name} ${path} ${response.status}`);
  if (!ok) {
    throw new Error(`${name} expected ${expected.join(" or ")}, got ${response.status}`);
  }
}

try {
  await check("login", "/login", [200]);
  await check("health", "/api/health", [200]);
  await check("public-control", "/api/public-control", [200]);
  await check("attachments", "/api/attachments", [401]);
  await check("chat", "/api/chat/stream", [401], {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId: "smoke", history: [] }),
    redirect: "manual",
  });
  await check("telemetry", "/api/admin/telemetry", [401]);
  await check("ready", "/api/ready", [200, 503]);
  console.log("Smoke tests passed.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Smoke tests failed.");
  process.exit(1);
}
