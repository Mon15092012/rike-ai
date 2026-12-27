import assert from "node:assert/strict";
import test from "node:test";
import { safeReturnPath } from "../src/lib/auth/redirects.ts";
import { isProtectedRole } from "../src/lib/auth/roles.ts";

test("keeps same-origin app paths after authentication", () => {
  assert.equal(safeReturnPath("/settings?tab=account"), "/settings?tab=account");
});

test("falls back for missing or relative return paths", () => {
  assert.equal(safeReturnPath(undefined), "/");
  assert.equal(safeReturnPath("settings"), "/");
});

test("blocks protocol-relative and backslash redirect paths", () => {
  assert.equal(safeReturnPath("//evil.example/path"), "/");
  assert.equal(safeReturnPath("/\\\\evil.example/path"), "/");
});

test("blocks control characters in redirect paths", () => {
  assert.equal(safeReturnPath("/settings\r\nLocation:https://evil.example"), "/");
});

test("treats super-admin and protected roles as non-demotable", () => {
  assert.equal(isProtectedRole({ role: "super_admin", isProtected: false }), true);
  assert.equal(isProtectedRole({ role: "admin", isProtected: true }), true);
  assert.equal(isProtectedRole({ role: "user", isProtected: false }), false);
});
