import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  parsePageLimit,
  validateCursor,
  validateCreateConversation,
  validateEditMessage,
  validateIdempotencyKey,
  validateSendMessage,
} from "../src/lib/api/v1/validation.ts";

const contract = JSON.parse(
  readFileSync(new URL("../docs/openapi/conversations-v1.json", import.meta.url), "utf8"),
);
const uuid = "3a9d2e5f-9720-4a4e-bf2f-3c8d912de001";

test("publishes the v1 conversation operations and OpenAPI version", () => {
  assert.equal(contract.openapi, "3.1.0");
  assert.equal(contract.info.version, "1.0.0");
  assert.equal(contract.paths["/conversations"].post.operationId, "createConversation");
  assert.equal(contract.paths["/conversations"].get.operationId, "listConversations");
  assert.equal(
    contract.paths["/conversations"].get.parameters.some((item) =>
      item.$ref.endsWith("SearchQuery"),
    ),
    true,
  );
  assert.equal(
    contract.paths["/conversations"].get.parameters.some((item) =>
      item.$ref.endsWith("ArchiveFilter"),
    ),
    true,
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}"].patch.operationId,
    "archiveConversation",
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}"].delete.operationId,
    "deleteConversation",
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}/messages"].get.operationId,
    "readMessageHistory",
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}/messages"].post.operationId,
    "sendMessage",
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}/messages/{messageId}"].patch.operationId,
    "editUserMessage",
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}/messages/{messageId}/regenerate"].post
      .operationId,
    "regenerateResponse",
  );
});

test("requires tenant selection and constrains pagination", () => {
  assert.equal(contract.components.parameters.TenantId.required, true);
  assert.equal(contract.components.parameters.Limit.schema.default, 20);
  assert.equal(contract.components.parameters.Limit.schema.maximum, 100);
  assert.deepEqual(parsePageLimit(null), { ok: true, value: 20 });
  assert.deepEqual(parsePageLimit("100"), { ok: true, value: 100 });
  assert.equal(parsePageLimit("101").ok, false);
  assert.equal(parsePageLimit("2.5").ok, false);
  assert.equal(validateCursor("opaque_cursor-1"), true);
  assert.equal(validateCursor("signed.payload-token"), true);
  assert.equal(validateCursor("cursor with space"), false);
});

test("validates conversation titles and rejects unknown request fields", () => {
  assert.deepEqual(validateCreateConversation({ title: "  Notes  " }), {
    ok: true,
    value: { title: "Notes" },
  });
  assert.equal(validateCreateConversation({ title: "  " }).ok, false);
  assert.equal(validateCreateConversation({ unexpected: true }).ok, false);
  assert.deepEqual(validateCreateConversation(undefined), { ok: true, value: {} });
});

test("accepts text or attachments and rejects invalid send payloads", () => {
  assert.equal(validateSendMessage({ content: " hello " }).ok, true);
  assert.equal(validateSendMessage({ content: "", attachmentIds: [uuid] }).ok, true);
  assert.equal(validateSendMessage({ content: "  " }).ok, false);
  assert.equal(validateSendMessage({ content: "x", attachmentIds: [uuid, uuid] }).ok, false);
  assert.equal(validateSendMessage({ content: "x", attachmentIds: Array(7).fill(uuid) }).ok, false);
  assert.equal(validateSendMessage({ content: "x", model: "invalid/model" }).ok, false);
  assert.equal(validateSendMessage({ content: "x", settings: { language: "fr" } }).ok, false);
  assert.equal(validateSendMessage({ content: "x", role: "assistant" }).ok, false);
  assert.equal(validateSendMessage({ content: "😀".repeat(50000) }).ok, true);
  assert.equal(validateSendMessage({ content: "x".repeat(100001) }).ok, false);
});

test("enforces edit and idempotency preconditions", () => {
  assert.equal(validateEditMessage({ content: " updated " }).ok, true);
  assert.equal(validateEditMessage({ content: " " }).ok, false);
  assert.equal(validateEditMessage({ content: "x", role: "assistant" }).ok, false);
  assert.equal(validateIdempotencyKey("client-key-0000001"), true);
  assert.equal(validateIdempotencyKey("short"), false);
  assert.equal(validateIdempotencyKey("invalid key with spaces"), false);
});

test("publishes stable error codes, stream events, and resource bounds", () => {
  const schemas = contract.components.schemas;
  assert.deepEqual(schemas.Message.properties.role.enum, ["user", "assistant"]);
  assert.equal(schemas.Message.properties.content.maxLength, 100000);
  assert.equal(schemas.Message.properties.attachments.maxItems, 6);
  assert.equal(schemas.AttachmentMetadata.properties.size.maximum, 10485760);
  assert.equal(schemas.ErrorEnvelope.required.includes("error"), true);
  assert.deepEqual(
    schemas.StreamEvent.oneOf.map((item) => item.properties.event.const),
    ["message.started", "message.delta", "message.completed", "error"],
  );
  assert.equal(
    contract.paths["/conversations/{conversationId}/messages"].post.parameters[0].$ref,
    "#/components/parameters/IdempotencyKey",
  );
});
