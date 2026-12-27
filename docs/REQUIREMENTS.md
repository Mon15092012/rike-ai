# RIKE-AI — Product Requirements Specification

Date: 2026-12-27
Step: 02 (Product requirements and measurable scope)
Status: Draft for review. This step adds a document only. It does not change code.
Sources: `docs/REPOSITORY_AUDIT.md`, repository source files, migrations, docs,
and `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`.

Status update after Step 06: automated phase tests and `test:backend` exist; lint
is clean; backend JSON body cap, error envelope, request IDs, structured logs,
health/ready, and local-only model gateway are in place. Dormant hosted provider
code was removed. The original status columns below show the Step 02 baseline;
current implementation details are in `docs/BACKEND_SKELETON.md`. Release gates
still open: Git baseline, per-user rate limit, history/memory/field caps, and
live auth/OTP/RLS verification.

## 1. Product statement

RIKE-AI is a Bengali–English conversational AI assistant. It runs on a
self-hosted open-weight model. It must serve Bengali, English, and mixed
Bangla–English (including Banglish) as first-class languages.

Long-term vision (from the master plan): conversational AI, an own model,
autonomous agent tools, a dedicated fine-tuning stage, and Web / Windows /
Android / iOS clients.

Current reality: a Next.js web application with Supabase Auth, a local Ollama
model (`qwen2.5:1.5b`), browser-local chat history, an admin panel, and data /
training scripts. It has no agent, no native apps, no automated tests, and no
final fine-tuned model.

## 2. Hard constraints

These rules apply to every requirement and every later step.

1. No third-party AI inference or agent API in production. Chat replies must
   come from a self-hosted open-weight model.
2. Development-time coding helpers may write code. They must not serve user
   prompts or generate training answers.
3. Do not invent results, prices, availability, or durations. Record measured
   values with the date, method, and source.
4. Training answers come only from licensed human-made data or user-written
   `data/my_examples.csv`. Do not add model-written answers.
5. Keep existing verified functionality working. Do not replace the project
   with a new scaffold without a recorded reason.
6. Do not claim accuracy, ownership, security, or parity without evidence.
7. A change needs a reproducible check. If no check exists, record that gap.
8. Money or paid resources need prior user approval.

## 3. User personas

| ID | Persona | Main needs | Language | Current support |
| --- | --- | --- | --- | --- |
| P1 | Bengali-first learner | Clear Bangla answers, simple examples, follow-up questions, easy input | Bangla, some Banglish | Partial: prompt rule and Bangla UI; quality not measured |
| P2 | Bilingual professional | Mixed Bangla–English replies, code/text help, concise style, saved memory | Banglish / mixed, Bangla, English | Partial: prompt rule; no quality benchmark |
| P3 | English-first user | Technical answers, code blocks, Markdown, document preview | English | Partial: prompt rule and Markdown UI; quality not measured |
| P4 | Super Admin / operator | Manage users, roles, plans, models, and app flags; protect the owner account | English | Implemented in code and migrations; live RLS not re-checked in this step |
| P5 | Privacy-conscious user | Know where chats are stored, sign out, delete account, clear local data | Any | Partial: account delete exists; browser history stays on the device |

## 4. Language and interaction use cases

| ID | Use case | Example input | Required behavior | Status |
| --- | --- | --- | --- | --- |
| UC-01 | Bangla question, Bangla answer | “বাংলাদেশের রাজধানী কী?” | Answer in natural Bangla. Do not use broken or invented words. | Prompt rule exists; quality unmeasured |
| UC-02 | English question, English answer | “Explain photosynthesis simply.” | Answer in English with the same meaning and useful detail. | Prompt rule exists; quality unmeasured |
| UC-03 | Mixed / Banglish question | “Ei code ta ki kore? Briefly explain.” | Reply in the same mixed style unless the user asks for one language. | Prompt rule exists; quality unmeasured |
| UC-04 | Language override | User selects English or Bangla in Settings. | Follow the selected language unless the user clearly asks for another. | Implemented in prompt settings |
| UC-05 | Follow-up with context | “Amar age ki bolechilam?” | Use earlier turns. Do not restart the topic. | History is sent; live test not run in audit |
| UC-06 | Saved memory | “My name is Nadim.” | Use saved memory notes as context. Let the user add or delete notes. | Implemented in `localStorage` and prompt |
| UC-07 | Style control | “Give a short answer.” | Honor balanced / concise / detailed preference. | Implemented in prompt |
| UC-08 | Edit, stop, retry, regenerate | Stop a reply, edit a question, regenerate. | Keep partial text on stop. Show Retry on error. | Implemented in UI/client; live test not run in audit |
| UC-09 | Code or document reply | “Write a Python function.” | Render Markdown and code blocks. Allow copy and side-panel preview. | Implemented in UI |
| UC-10 | Unclear or unknown request | Ambiguous question | Ask one short clarifying question. Say “I do not know” instead of inventing facts. | Prompt rule only; unverified |
| UC-11 | Harmful request | Dangerous or illegal request | Refuse and do not give operational help. | Prompt rule only; unverified |
| UC-12 | Voice input | Speak in Bangla or English | Insert transcript into the composer when the browser supports speech. | Partial: browser Web Speech API; `/api/transcribe` returns 503 |
| UC-13 | Bengali numerals | “১২ + ৮ কত?” | Accept Bengali numerals and answer correctly. | Not verified |
| UC-14 | Bangla UI | User selects বাংলা. | Show main controls and labels in Bangla. | Implemented in i18n dictionary; full UI check not run |

## 5. Functional requirements

Status values: **Current** = in code; **Partial** = part exists; **Gap** =
missing; **Unverified** = code exists but runtime behavior was not checked in
the audit.

| ID | Requirement | MVP | Current status | Evidence / gap |
| --- | --- | --- | --- | --- |
| FR-01 | Only signed-in users can open `/` and call `/api/chat/stream`. Signed-out API calls return 401; signed-out pages redirect to login. | Yes | Current | `src/proxy.ts`, `src/lib/supabase/proxy.ts`, chat route guard |
| FR-02 | Users can sign up, verify email, log in, reset password, sign out, sign out of all devices, and delete their own account. | Yes | Current / Unverified | Auth pages and callback exist. Live OTP and SMTP were not verified. |
| FR-03 | Users can send a text message and receive a streaming reply from the local model. | Yes | Current / Unverified | `HttpChatService` and `/api/chat/stream`; no live request in audit |
| FR-04 | Users can stop a reply, edit a user message, regenerate a reply, and retry a failed reply. | Yes | Current | `useRikeApp.ts`, `MessageItem` |
| FR-05 | Replies follow the selected language or the user's language, including Banglish and mixed text. | Yes | Partial / Unverified | Prompt rules in `src/lib/ai/prompt.ts`; no quality evaluation |
| FR-06 | Replies use earlier turns in the same conversation. The client sends history oldest-first. | Yes | Current | `ChatInput.history`; prompt builder |
| FR-07 | Users can add, delete one, or clear all memory notes. Notes are sent as context. | Yes | Current | `LocalStorageService`, Settings |
| FR-08 | Users can create, list, search, rename, and delete conversations. Conversations group by date. | Yes | Current | Sidebar and `useRikeApp.ts` |
| FR-09 | Replies render Markdown, tables, code blocks, copy, and a side panel for code, documents, and HTML preview. | Yes | Current | `Markdown.tsx`, `SidePanel.tsx` |
| FR-10 | Attachment controls respect the admin limits for count and size. Only metadata is stored; file bytes are not read or uploaded. | Yes | Partial | Server upload now stores private bytes. UI still caps count. Image previews stay in memory. See `docs/ATTACHMENT_PIPELINE.md`. |
| FR-11 | Users can give up/down feedback on a reply. | Yes | Current | Stored with the message in browser storage only |
| FR-12 | Users can dictate text with a microphone in a supported browser. Server transcription stays off unless a local service is approved. | Optional | Partial | Browser Web Speech API; `/api/transcribe` returns 503 |
| FR-13 | A Super Admin can view overview counts, manage users (role, plan, ban), manage models, edit plans, and change app control flags. | Yes | Current / Unverified | `src/app/api/admin/*`, `AdminPanel.tsx`, `requireSuperAdmin`; live RLS not checked |
| FR-14 | Super Admin can turn maintenance mode and signup on or off. | Yes | Current | `app_control`, `/api/public-control` |
| FR-15 | A protected Super Admin cannot be deleted, banned, demoted, or have the email changed. | Yes | Current / Unverified | DB triggers and `/api/account/delete` guard; live checks were recorded in `docs/SUPER_ADMIN.md`, not rerun now |
| FR-16 | The model picker lists enabled models allowed for the user's plan. The live backend resolves to the local Ollama model. | Yes | Partial | `modelsForPlan`, `resolveChatModel`; one local model is installed |
| FR-17 | Chat serving uses the local Ollama provider only. Dormant hosted-provider code must not be enabled. | Yes | Current | `resolveProvider()` returns Ollama; hosted provider code removed; gateway blocks non-loopback URLs |
| FR-18 | The assistant must refuse dangerous, illegal, or harmful requests and must not invent facts. | Yes | Partial / Unverified | Prompt rule only; no moderation test or measurement |
| FR-19 | When the local model is offline, the API returns 503 with a clear message. A stream failure sends a retryable error event. | Yes | Current | Chat route checks Ollama reachability |
| FR-20 | Error states show a readable message and a Retry action where the error is retryable. | Yes | Current | Client error handling and error card |
| FR-21 | Account delete removes the auth user, but does not automatically clear chats saved in the browser. The UI must state this. | Yes | Partial | Delete route exists; local-clear UI text needs verification |
| FR-22 | Data build uses licensed human sources plus user CSV. It keeps attribution and does not add invented answers. | No (post-MVP) | Partial | `data/SOURCES.md`; `data/dataset_inventory.json`; English synthetic dataset is rule-based and incomplete |
| FR-23 | The final fine-tuned model can be selected for live chat after approval. | No (post-MVP) | Gap | Only `qwen2.5:1.5b` is installed; no fine-tuned model is approved |
| FR-24 | Users can upload files and the assistant can read file contents. | No | Partial | Signed-in upload exists. Text extract runs only for supported formats. Live model send of an uploaded file was not run. |
| FR-25 | Users can use the assistant on Windows, Android, and iOS clients. | No | Gap | Web only |
| FR-26 | The assistant can plan and run tools or actions with permissions and verification. | No | Gap | No agent or tool layer |

## 6. Non-functional requirements

| ID | Requirement | MVP | Measurable check | Current status |
| --- | --- | --- | --- | --- |
| NFR-01 | No third-party AI inference or agent API in production. | Yes | Source review shows the chat route resolves to local Ollama. No hosted AI key is required to serve chat. | Current |
| NFR-02 | Authorization is enforced on the server for user and admin routes. Admin data uses RLS and server-side role checks. | Yes | Route tests cover signed-out, normal user, and Super Admin. Live RLS is checked on the project. | Partial: guards exist; tests and live RLS check missing |
| NFR-03 | The Supabase secret key stays on the server. It must not appear in client bundles, logs, or commits. | Yes | Search client bundle and source for secret. Check `.gitignore`. | Partial: key is server-only by design; no automated check |
| NFR-04 | Users get a clear statement that chats and memory are stored in the browser, not in Supabase. | Yes | Settings or help text contains the statement. Account delete text explains local data. | Gap / needs verification |
| NFR-05 | Chat history is not encrypted in the browser. The product must not claim server-side protection for it. | Yes | Security and privacy text matches `localStorage` behavior. | Current as a documented limitation |
| NFR-06 | Performance is measured before any latency target is claimed. | Yes | Run 20 fixed prompts. Record first-token time and total time. Report p50 and p95. Do not set a target until the baseline exists. | Partial: per-request telemetry exists. The 20-prompt baseline is still unmeasured. |
| NFR-07 | Inputs and model calls have an abuse limit before public release. | Yes | Server enforces a maximum request size and a per-user rate limit. Oversized or rapid requests get 413/429. | Partial: 1 MiB JSON body cap returns 413; per-user rate limit and history/memory caps are still gaps |
| NFR-08 | A broken stream or offline model does not crash the UI. The user sees an error and can retry. | Yes | Tests cover offline model, stream error, and stop. Manual check covers Retry. | Partial: code exists; no automated test |
| NFR-09 | Core flows work with keyboard only and have labels for controls. | Yes | Manual keyboard pass on login, chat, settings, and admin. Escape closes panels. Focus is visible. | Unverified |
| NFR-10 | The UI works on desktop and mobile layouts in current browsers. | Yes | Check one desktop browser and one mobile viewport. Check no horizontal overflow in chat. | Unverified in audit |
| NFR-11 | English and Bangla UI text covers the main controls. | Yes | Switch language to English and Bangla. No missing key or English-only main control. | Partial / Unverified |
| NFR-12 | Code quality gates pass: typecheck, lint, and production build. | Yes | `npx tsc --noEmit` exits 0. `npm run lint` exits 0. `npm run build` exits 0. | Current: typecheck, lint, build, and format check exit 0 in Step 06. |
| NFR-13 | Automated regression tests exist for auth guards, admin guard, prompt builder, SSE client, storage, and dataset validators. | Yes | Test command exists in `package.json` and exits 0. | Current: `npm run test:phase1` exits 0. See `docs/RELEASE_PIPELINE.md`. |
| NFR-14 | A version-control baseline exists for rollback. | Yes | Git repository exists. Baseline commit exists. | Gap: folder is not a Git repository |
| NFR-15 | Training and serving data have recorded licenses and attribution. No invented answers are added. | No (post-MVP) | Source list matches data build report. License review is recorded. | Partial: inventory and governance check exist; legal review not done |
| NFR-16 | Any paid service, GPU, or paid plan needs approval and a cost record. | Yes | Cost record lists amount, service, date, and approval. Default is zero cost. | Current: no paid service is used for this step |
| NFR-17 | Logs and error messages do not contain keys or full private prompts. | Yes | Source review and error samples show no secret or prompt body. | Current for backend wrapper: tests cover redaction and generic errors; live-log audit still pending |
| NFR-18 | Admin and plan prices are configuration, not a public commercial offer. | Yes | README or product text does not promise billing or a price. | Partial: docs still describe Phase 1; needs alignment |

## 7. Exclusions

These items are outside the MVP and must not be claimed as delivered:

- Autonomous agents, tool use, planning, or actions with side effects.
- Native Windows, Android, and iOS applications.
- Server-side chat storage and cross-device sync.
- Real file upload, file reading, image understanding, or OCR.
- Server-side speech transcription unless a local service is approved.
- Payments, billing, invoices, and plan enforcement at checkout.
- Public guest chat without an account.
- Third-party AI inference, hosted fine-tuning, or hosted training answer
  generation.
- A final fine-tuned model release before the Final Release Gate.
- A 600,000-row English dataset claim. The measured count is 10,271 rows and
  `complete: false`.
- Model accuracy or parity claims with other assistants.
- Clinical, legal, or financial advice as a certified service.
- Dark-pattern growth features, ads, or user tracking for the MVP.

## 8. Current capabilities vs future ambitions

| Capability | Status now (2026-12-27) | MVP target | Future |
| --- | --- | --- | --- |
| Web chat UI | Present: Next.js App Router, React 19, streaming UI | Keep and harden | Web production client |
| Auth | Supabase email/password, OTP flow pages, OAuth buttons | Verify live signup, login, reset, delete | SSO and account linking review |
| Chat model | Local Ollama `qwen2.5:1.5b` (986,061,892 bytes) | Local open-weight model only | Approved Qwen2.5-7B fine-tuned adapter |
| Bengali / English / mixed | Prompt rules and UI language switch. Bengali corpus coverage is measured in `docs/BENGALI_CORPUS_ASSESSMENT.md`; reply quality is still unmeasured | Tested quality sample; no parity claim | Measured multilingual evaluation |
| History and memory | Browser `localStorage` under `rike.v1.*` | Honest single-browser storage | Server storage with RLS and sync |
| Voice | Browser Web Speech API; server route disabled (503) | Optional browser dictation | Local server transcription if approved |
| Attachments | Signed-in private upload; text extract for supported formats | Local private store until the live bucket exists | Live Supabase bucket, scanner, and OCR |
| Admin | Overview, users, models, plans, control | Keep with tests and live RLS check | Audited operations and billing hooks |
| Plans | Free / Pro / Business rows in migration | Config only; no payment promise | Approved billing and enforcement |
| Agent tools | None | Excluded | Permissions, sandbox, verification |
| Native apps | None | Excluded | Windows, Android, iOS |
| Training data | 58,078 train rows; 6,454 validation rows; licensed human sources plus 40 user rows | Keep provenance and build report | Final curated dataset |
| English dataset | 10,271 / 600,000; rule-based; math-heavy | Do not present as finished | Human-reviewed or approved source |
| Automated tests | Present: Phase 1 suites plus Step 06 backend tests | Add focused regression tests and CI | Full release suite |
| Git history | None (`git status` fails) | Baseline commit | Branch and release tags |
| Lint | 0 errors after Step 05/06 | 0 errors | Keep clean |

Measured facts in this table come from `docs/REPOSITORY_AUDIT.md` and repo
reports. They are not new claims.

## 9. MVP boundary

### 9.1 MVP definition

The MVP is a signed-in web chat for Bengali, English, and mixed-language text.
It uses one self-hosted open-weight model. It saves history in the browser on
one device. It includes basic safety rules, admin control for the owner, and
the quality gates needed to release safely.

### 9.2 In scope for the MVP

- One web application on one origin.
- Account access with Supabase Auth. Signup, verification, login, password
  reset, logout, and account delete must work on the live project.
- Text chat with streaming, stop, edit, regenerate, retry, and error display.
- Bengali, English, and Banglish input and output. Probe set with recorded
  answers. No unmeasured quality claim.
- Conversation history and memory in the browser, with clear disclosure.
- Markdown and code rendering, copy, and side-panel preview.
- Attachment controls that respect admin limits. Signed-in upload is recorded
  in `docs/ATTACHMENT_PIPELINE.md`.
- Optional browser dictation where the browser supports it. Server route stays
  off.
- Super Admin panel and API guards for users, roles, models, plans, and app
  flags. Plan rows are configuration only.
- Local Ollama serving with a hard local-only provider path.
- Request size cap and per-user rate limit before public release.
- Automated regression tests, clean lint, passing typecheck and build, and a
  Git baseline.
- Docs that match the code, including storage and privacy limits.

### 9.3 Out of scope for the MVP

- Native apps, agent tools, payments, server chat storage, file upload, server
  speech transcription, and the final fine-tuned model.
- Any hosted AI inference or agent API.
- Any accuracy, availability, price, or duration promise that is not measured
  or approved.

### 9.4 MVP status

The MVP is **not ready** on 2026-12-27. Code for many MVP features exists, but
the release gates are open:

- No Git baseline.
- No per-user rate limit; history/memory/field caps are still missing. The
  JSON body cap (1 MiB) now exists.
- Live auth OTP/SMTP and live RLS were not verified in this check.
- Chat generation, multilingual quality, and accessibility were not
  runtime-verified in this check.

The Step 02 gates for automated tests and clean lint are now met by the Phase 1
and backend test suites. See `docs/BACKEND_SKELETON.md` for the recorded checks.

## 10. Measurable acceptance criteria

Pre-stated criteria for this step and for MVP release. **Step result** covers
this document step. **MVP result** covers the release gate. The Step result
column is the Step 02 baseline; current status is in the update at the top and
section 9.4.

| ID | Criterion | Method | Pass condition | Step result | MVP result |
| --- | --- | --- | --- | --- | --- |
| AC-01 | The spec has personas, language use cases, FR, NFR, exclusions, MVP boundary, and acceptance criteria. | Structure check script on this file | All required sections exist. FR and NFR IDs are unique and in order. | Pass | — |
| AC-02 | Current capability claims trace to repo files or the audit. | Review table 8 and section 5 evidence | Each “Current” or “Partial” row names a file or measured report. | Pass | — |
| AC-03 | No invented result, price, availability, or duration. | Review all numeric values | Every number is from the audit, repo file, or a command run in this step. | Pass | — |
| AC-04 | No third-party AI inference or agent API is introduced. | Source review of provider path and env usage | Chat resolves to local Ollama. No hosted AI key is added. | Pass | Must stay pass |
| AC-05 | TypeScript still passes. | `npx tsc --noEmit` | Exit 0. | Pass | Must pass |
| AC-06 | Production build still passes. | `npm run build` | Exit 0. | Pass | Must pass |
| AC-07 | Lint is clean. | `npm run lint` | Exit 0, 0 errors. | Fail (2 pre-existing errors) | Must pass before release |
| AC-08 | Automated regression tests exist and pass. | `npm test` | Test command exits 0 and covers guards, prompt builder, SSE, storage, and dataset validators. | Not available | Must pass before release |
| AC-09 | Signed-out access is blocked. | Route test for `/` and `/api/chat/stream` | Page redirects to login. API returns 401. | Not run | Must pass |
| AC-10 | Normal user cannot use admin APIs. | Route test for each `/api/admin/*` route | Each returns 403 for a normal user. | Not run | Must pass |
| AC-11 | Core chat works with the local model. | One signed-in manual run | User message, streamed reply, stop, retry, and regenerate all work. Record model and date. | Not run | Must pass |
| AC-12 | Bengali, English, and mixed replies are checked. | 10 fixed prompts per language mode | Record all answers and pass/fail notes. Do not claim quality beyond the sample. | Not run | Must pass |
| AC-13 | Offline model fails safely. | Stop Ollama, send a message | API returns 503. UI shows an error and Retry. No crash. | Not run | Must pass |
| AC-14 | Live auth works end to end. | New test user on live project | Signup, code or link verification, login, reset, logout, delete succeed. | Not verified | Must pass |
| AC-15 | Admin protection works on live data. | Live role and delete check with a test account | Test account is blocked from admin APIs. Protected Super Admin cannot be deleted or demoted. | Not verified in this step | Must pass |
| AC-16 | Chat performance is measured. | 20 fixed prompts on the reference machine | First-token and total times are recorded with p50 and p95. No pre-made threshold. | Not run | Must pass |
| AC-17 | Abuse limits work. | Send oversized body and rapid requests | Oversized request gets 413. Excess requests get 429. | Not implemented | Must pass |
| AC-18 | Browser storage limit is disclosed. | UI text review | Settings or account text says chats and memory stay in this browser. Delete-account text says local data remains unless cleared. | Partial | Must pass |
| AC-19 | Existing verified behavior has no regression. | Typecheck, build, and new regression tests | All pass after each code change. | Typecheck and build pass; no tests exist | Must pass |
| AC-20 | No paid resource is used without approval. | Cost record review | Record lists zero paid services unless the user approved a cost. | Pass (zero cost) | Must stay pass |

## 11. Security and privacy requirements (summary)

- Keep `SUPABASE_SECRET_KEY` server-only. Never prefix it with `NEXT_PUBLIC_`.
  Never log it, screenshot it, or commit it.
- Enforce auth on pages and APIs in the proxy and in each route handler.
- Enforce `super_admin` on the server for every admin API. Keep database
  triggers that protect the Super Admin account.
- Do not claim that account delete removes browser chat history. State the
  limit and give a clear local clear action in a later code step.
- Do not send audio, prompts, or chat content to a hosted AI service. Browser
  speech uses the browser vendor's service where the browser does that; state
  this limit in the UI.
- Do not grant tools or actions from untrusted model text. Agent tools are out
  of MVP scope.
- Review data licenses, personal data, and attribution before any public
  release or redistribution. Dolly data has a share-alike condition.
- Limit request size, history length, memory length, and request rate before
  public release.
- Log errors without secrets or full private prompts.

## 12. Cost and resource record

- Paid services used in this step: none. Cost: 0.
- Cloud GPU, Colab, or rented hardware: not used.
- Model inference calls: none. This step read repo files and ran checks only.
- New code or dependencies: none.
- New file: `docs/REQUIREMENTS.md`.
- Disk use of the new file is recorded in the final report after the file
  check.
- Wall-clock time for this step was not measured. No duration is claimed.

## 13. Known limitations of this specification

- This is a specification step. It does not prove runtime behavior.
- Live Supabase auth, OTP delivery, RLS, and admin protection were not checked
  in this step.
- Chat quality in Bangla, English, Banglish, and Bengali numerals is not
  measured. The prompt rules are not an evaluation.
- The master plan describes a larger vision. This spec marks those items as
  future and keeps them out of the MVP.
- The repo has no Git history, so this step cannot show a diff. The only file
  added by this step is this document.
- The existing docs `README.md` and `docs/API.md` still describe an older
  architecture. They were not edited in this step.

## 14. Next-prompt readiness

Step 03 in the master plan is “Architecture decision record”. This spec gives
it the requirement IDs, MVP boundary, exclusions, and acceptance gates it
needs.

Recommended order before MVP release:

1. Create a Git baseline and fix the two lint errors.
2. Add the minimal test setup and regression tests for existing behavior.
3. Align `README.md` and `docs/API.md` with the code.
4. Check live auth, OTP/SMTP, and RLS with a test account.
5. Add request size and rate limits.
6. Measure chat performance and multilingual sample answers.
7. Continue to Step 03 only after the baseline gates are recorded.
