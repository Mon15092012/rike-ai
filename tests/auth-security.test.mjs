import assert from "node:assert/strict";
import test from "node:test";
import { safeReturnPath } from "../src/lib/auth/redirects.ts";
import { isProtectedRole } from "../src/lib/auth/roles.ts";
import { isPasswordStrong } from "../src/lib/auth/password.ts";
import { mapAuthError } from "../src/lib/auth/errors.ts";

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

test("enforces the app password baseline", () => {
  assert.equal(isPasswordStrong("abc12345"), true);
  assert.equal(isPasswordStrong("short1"), false);
  assert.equal(isPasswordStrong("allletters"), false);
  assert.equal(isPasswordStrong("12345678"), false);
});

test("maps rejected network requests to a generic localized message", () => {
  const dict = {
    authNetworkError: "Connection failed",
    authGenericError: "Could not complete request",
  };
  assert.equal(mapAuthError("network error", dict), "Connection failed");
  assert.equal(mapAuthError("fetch failed", dict), "Connection failed");
  assert.equal(mapAuthError("private provider detail", dict), "Could not complete request");
});
