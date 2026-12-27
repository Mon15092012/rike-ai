# RIKE-AI — File attachment pipeline

Date: 2026-12-28
Step: 20 (File attachment pipeline)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/THREAT_MODEL.md`, `docs/DATABASE_SCHEMA.md`, `docs/API.md`,
`src/components/ChatView.tsx`, `src/app/api/chat/stream/route.ts`,
`supabase/migrations/20261227170000_core_tenant_data.sql`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Uploaded content is untrusted data. It is never an instruction.
- Do not claim a malware scan passed when no scanner ran.
- Prompt 19 summaries are not part of this step.

## 1. Current attachment facts

These facts were read from the repository before this step changed code.

| Fact | Current value | Source |
| --- | --- | --- |
| Composer attachments | UI-only. Bytes stay in the browser. | `src/components/ChatView.tsx` |
| Saved attachment data | Metadata only: name, size, mime, kind | `src/lib/useRikeApp.ts` |
| Chat prompt | File names and sizes. Bytes are not available. | `src/lib/ai/assemble.ts` |
| Upload HTTP API | planned in `docs/API.md`, not implemented | repository route list |
| Size and count limits | default 6 files, 10 MB | `src/lib/control/types.ts` |
| Existing metadata table | `attachment_metadata` requires a message id | core tenant migration |
| Live tenant for this signed-in account | previous step recorded `tenant_not_provisioned` | `docs/PERSISTENT_MEMORY.md` |

## 2. Pipeline policy

1. Upload, read, and delete require a signed-in user. The server uses that
   user id. The client cannot choose another user's id.
2. Each upload stores: `id`, `userId`, original `fileName`, `mediaType`,
   `byteSize`, `sha256`, `scanStatus`, `extractStatus`, timestamps, and
   `expiresAt`.
3. Allowed types are: `image/png`, `image/jpeg`, `image/webp`, `image/gif`,
   `text/plain`, `text/markdown`, `text/csv`, `application/json`, and
   `application/pdf`. SVG, HTML, script, and executable types are rejected.
4. Size must be greater than 0 and at most 10 MiB, matching the default
   `maxAttachmentMb` of 10.
5. The server computes SHA-256 over the stored bytes. The client hash is
   ignored.
6. Malware scanning is an integration point. The default scanner records
   `not_configured`. That status is not `clean`.
7. Bytes go to private object storage. The API does not return a public URL.
   Downloads use `Content-Disposition: attachment`.
8. Text is extracted only for `text/plain`, `text/markdown`, `text/csv`, and
   `application/json`. Images and PDF are stored without text extraction.
9. Extracted text is capped at 4000 characters and wrapped as untrusted user
   data before it can enter a chat turn.
10. Retention is the policy constant `ATTACHMENT_RETENTION_MS`. Expired
    objects are deleted on access. This constant is policy, not a measured
    product lifetime.
11. The owner can delete one object. Account delete also removes that user's
    objects.
12. Live storage uses a private local directory when the new table or bucket
    is unavailable. The directory is not served as static files.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P20-01 | Upload, read, and delete require sign-in. | Source review and unauthenticated HTTP probe if a local server is already running. | Routes call `getSignedInUser`. Unauthenticated probe, if run, returns 401. |
| P20-02 | Type and size limits reject bad files. | Domain tests for SVG, empty file, and oversize file. | Each case is rejected. An allowed text file is accepted. |
| P20-03 | Content hash is SHA-256 of stored bytes. | Upload known bytes. | Stored hash matches an independent SHA-256 of those bytes. |
| P20-04 | Objects stay private. | Inspect store keys and download headers. | No public URL is returned. Download uses attachment disposition. |
| P20-05 | Scanner integration does not invent a clean result. | Run the default scanner. | Status is `not_configured`. Status is not `clean`. |
| P20-06 | Text extract runs only for supported formats. | Extract a text file and a PNG. | Text file returns text. PNG extract status is `unsupported`. |
| P20-07 | Extracted content is untrusted data. | Wrap extracted text that contains an instruction-like line. | Wrapped block is labeled untrusted. Chat assembly keeps it in the user turn, not as a system instruction. |
| P20-08 | Access control isolates users. | User B reads or deletes user A's object. | B receives not found. A's object stays. |
| P20-09 | Retention deletes expired objects. | Store with `nowMs`, then access after expiry. | Expired object is gone. |
| P20-10 | Delete removes metadata and bytes. | Delete an owned object, then read it. | Read fails. Bytes are gone. |
| P20-11 | Schema contract includes the new table, RLS, and private bucket. | Run the attachment schema check. | Check exits 0. |
| P20-12 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P20-13 | No invented numbers. | Compare published counts with test or command output. | Every published count and test outcome comes from this step's code or recorded run. |

## 4. Out of scope

- Prompt 19 conversation summaries
- OCR or PDF text extraction
- A live third-party malware scanner
- Public CDN URLs
- Hosted AI APIs

## 5. Measurement results

Recorded on 2026-12-28 from the commands in section 8 and from the live
local probes listed below.

| ID | Result |
| --- | --- |
| P20-01 | Pass. Routes call `getSignedInUser`. Unauthenticated probes on `http://localhost:3000` returned `401` with `{"error":"Sign in required."}` for `GET/POST /api/attachments`, `GET/DELETE /api/attachments/{id}`, and `GET /api/attachments/{id}/content`. |
| P20-02 | Pass. `npm run test:attachments` rejected SVG, empty file, and oversize file, and accepted an allowed text file. Signed-in `POST` of `icon.svg` returned `400` and `{"error":"File type is not allowed."}`. |
| P20-03 | Pass. Signed-in upload of `note.txt` with bytes `pipeline note` returned sha256 `c3a9ff7915e3706587f9c6050e016e6c70145f325c288de007ee53e636a0b92c`. Independent Node SHA-256 of those bytes matched. `byteSize` was `13`. |
| P20-04 | Pass. Upload payload had no public URL. Download returned `200`, body `pipeline note`, `content-disposition: attachment; filename="note.txt"`, `x-content-type-options: nosniff`, and `cache-control: private, no-store`. |
| P20-05 | Pass. Default scanner and the uploaded object used `scanStatus` `not_configured`. Status was not `clean`. |
| P20-06 | Pass. Text extract returned `extracted` for a text file. PNG extract status was `unsupported`. Live `note.txt` extract status was `extracted`. |
| P20-07 | Pass. Wrapped extract contained `UNTRUSTED_ATTACHMENT_DATA`. Assembled chat kept the instruction-like line in the user turn and not in the system turn. |
| P20-08 | Pass. User B could not read user A's object. A's object stayed until A deleted it. |
| P20-09 | Pass. Access after `nowMs + ATTACHMENT_RETENTION_MS` removed the expired object. |
| P20-10 | Pass. After owner delete, download failed. Signed-in `DELETE` returned `204`. Later `GET` returned `404` and `{"error":"Attachment not found."}`. |
| P20-11 | Pass. `npm run check:attachment-schema` exited 0: `Attachment schema contract passed: 1 table has RLS and a private bucket.` |
| P20-12 | Pass. Listed commands exited 0. See section 8. |
| P20-13 | Pass. Published counts and outcomes come from this step's recorded runs. |

Live signed-in probes from the browser session:

- `POST /api/attachments` of `note.txt` returned `201`.
- `createdAt` was `2026-12-27T18:53:43.308Z`. `expiresAt` was
  `2027-01-26T18:53:43.308Z`. Those timestamps are the recorded policy
  window, not a measured product lifetime.
- Composer attach of `ui-note.txt` showed listitem `ui-note.txt 7 B` and
  `Remove ui-note.txt`. Signed-in `GET /api/attachments` returned that
  object with sha256
  `6a140f208e5309b2e1c6afff9858681a7449db219eed88a979c88506cd77e598`.
  Remove cleared the chip. Later `GET /api/attachments` returned `[]`.
- REST probe of the live Supabase project returned `404` `PGRST205` for
  `user_attachments` and `400` `NoSuchBucket` for `rike-attachments`.

A live chat send of an uploaded attachment through the model was not run.

## 6. Files for this step

- Added `docs/ATTACHMENT_PIPELINE.md`
- Added `src/lib/attachments/policy.ts`
- Added `src/lib/attachments/hash.ts`
- Added `src/lib/attachments/scan.ts`
- Added `src/lib/attachments/extract.ts`
- Added `src/lib/attachments/untrusted.ts`
- Added `src/lib/attachments/types.ts`
- Added `src/lib/attachments/store.ts`
- Added `src/lib/attachments/pipeline.ts`
- Added `src/lib/attachments/enrich.ts`
- Added `src/app/api/attachments/route.ts`
- Added `src/app/api/attachments/[id]/route.ts`
- Added `src/app/api/attachments/[id]/content/route.ts`
- Added `supabase/migrations/20261228020000_attachment_pipeline.sql`
- Added `scripts/check-attachment-schema-contract.mjs`
- Added `tests/attachment-pipeline.test.mjs`
- Updated `src/app/api/chat/stream/route.ts`
- Updated `src/components/ChatView.tsx`
- Updated `src/app/api/account/delete/route.ts`
- Updated `docs/API.md`
- Updated `docs/THREAT_MODEL.md`
- Updated `docs/CHAT_SHELL.md`
- Updated `docs/REQUIREMENTS.md`
- Updated `README.md`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `.gitignore`
- Prettier also reformatted `README.md`, `scripts/check-schema-contract.mjs`,
  `tests/conversation-persistence.test.mjs`,
  `src/app/api/v1/conversations/route.ts`,
  `src/lib/conversations/pagination.ts`, and
  `src/app/api/v1/conversations/[conversationId]/messages/route.ts` so
  `format:check` could pass.

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- Live bytes are stored under `.data/attachments` because the new table and
  bucket are not on the live Supabase project.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run test:attachments` reported duration 374.0911 ms on the recorded
  run.
- `npm run build` reported `Compiled successfully in 1695ms` and generated
  29 routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Attachment pipeline tests | `npm run test:attachments` | Exit 0. 8 tests passed. Duration 374.0911 ms. |
| Persistent memory tests | `npm run test:prefs` | Exit 0. 8 tests passed. Duration 12.559 ms. |
| Short-term memory tests | `npm run test:memory` | Exit 0. 7 tests passed. Duration 361.14 ms. |
| Context assembly tests | `npm run test:context` | Exit 0. 11 tests passed. Duration 6474.2562 ms. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. Duration 8.359 ms. |
| Tokenizer regression | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.309s. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. Duration 12.1406 ms. |
| Chat shell contract | `npm run test:chat-shell` | Exit 0. 4 tests passed. Duration 8.4781 ms. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 base tables have RLS; tenant keys, metadata-only storage, and durable chat snapshot checks are present.` |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. `Memory schema contract passed: 2 tables have RLS and user-owned keys.` |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. `Attachment schema contract passed: 1 table has RLS and a private bucket.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 1695ms. TypeScript finished in 2.8s. 25 static pages. 29 routes generated. |

Node warned that `package.json` has no `"type": "module"`. The tests still
passed.

## 9. Known limitations

- The Prompt 20 migration was not applied to the live Supabase project.
  Live bytes use a private local directory. Cross-device object storage is
  not live.
- No malware scanner is configured. Uploads record `not_configured`. That
  is not a clean scan.
- Text extract runs only for plain text, markdown, CSV, and JSON. Images
  and PDF are stored without text extraction. OCR was not added.
- The composer file picker still lists types the server rejects, including
  `.doc`, `.html`, and BMP. A rejected file is skipped and the server error
  is shown.
- The UI still caps files at the control value `maxAttachments`. The upload
  API does not enforce that count.
- Retention deletes expired objects on access. No background sweeper was
  added.
- Chat send of an uploaded attachment through the live model was not run.
  Unit tests cover untrusted wrapping and assembly.
- Account delete calls `deleteUserAttachments`. That path was not exercised
  against a live signed-in delete-account request in this step.
- `docs/DATABASE_SCHEMA.md` and `npm run check:schema` still describe the
  earlier 10-table contract. The new table is checked by
  `npm run check:attachment-schema`.
- CI now runs `npm run test:attachments` and
  `npm run check:attachment-schema`. That workflow was not executed on
  GitHub in this step.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.
- Production build generated 29 routes. Prompt 18 recorded 26. This step
  added `/api/attachments`, `/api/attachments/[id]`, and
  `/api/attachments/[id]/content`.
- Prompt 19 conversation summaries were not started.

## 10. Security and privacy implications

- Attachment APIs require a signed-in user. Unsigned probes returned 401.
- The server uses the signed-in user id. Another user cannot read or delete
  the owner's object.
- Allowed types and magic bytes are checked on the server. SVG, HTML,
  script, and executable types are rejected.
- Downloads use attachment disposition, `nosniff`, and private no-store
  cache headers. The API does not return a public URL.
- SHA-256 is computed on the server from stored bytes.
- Default scan status is `not_configured`. The app does not claim a file is
  clean.
- Extracted text is capped and wrapped as untrusted user data. It is placed
  in the user turn, not as a system instruction.
- Local attachment files are not encrypted. Anyone who can read the server
  disk can read stored bytes and extracted text.
- Chat remains on local Ollama. No hosted AI key was added.
- Future logs must not store file bytes or extracted text.

## 11. Next-prompt readiness

The master plan lists Prompt 19 summaries before this step. Prompt 19 was
not started. Prompt 21 is search and conversation management. Apply
`supabase/migrations/20261228020000_attachment_pipeline.sql` before treating
Supabase attachment storage as live. A real scanner can replace
`defaultMalwareScanner` without changing the upload contract.

## 12. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- Signed-in upload with type and size limits, SHA-256, and a malware
  scanning integration point.
- Private local object storage, owner access control, retention on access,
  and delete.
- Text extract only for supported formats.
- Extracted content is treated as untrusted data, never as executable
  instructions.

### Tests

See section 8. Attachment tests, listed regressions, format, lint,
typecheck, and production build passed.

### Known limitations

See section 9.

### Security and privacy

See section 10.

### Next-prompt readiness

See section 11.
