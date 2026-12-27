# RIKE-AI — Repository Audit and Baseline

Audit date: 2026-12-27
Scope: the full repository at the project root. This step inspected files and ran
read-only checks. It did not change application code, data, or configuration.

## 1. Audit criteria and result

| Criterion | Result |
| --- | --- |
| Complete inventory of languages, frameworks, services, entry points, features, tests, deployment files, debt | Done. See sections 2–8. |
| Architecture map | Done. Section 2. |
| Dependency inventory | Done. Section 3. |
| Risk register | Done. Section 9. |
| Baseline test/check report with exact commands and outcomes | Done. Section 10. |
| No code modified | Verified: only this new document was added. |
| No third-party AI inference/agent API introduced | Verified: no runtime provider was changed or added. |
| No invented results, prices, availability, or durations | All numbers below are measured or copied from files in this repo and are marked as such. |

## 2. Repository summary and architecture map

RIKE-AI is a single-repository web application plus local training/data tooling.

- Frontend and server: Next.js 16.5.3 (App Router, Turbopack), React 19.3.1,
  TypeScript 5 (strict), Tailwind CSS 4.3.3, ESLint 10.
- Auth and database: Supabase (linked project `cykexsyrjenklgsxqare`, region
  `ap-southeast-1`). Auth is live. Chat/settings/memory still live in browser
  `localStorage`. Admin tables exist in migrations.
- AI serving: self-hosted Ollama at `http://127.0.0.1:11434` (override with
  `OLLAMA_BASE_URL`). `resolveProvider()` is hard-coded to return Ollama.
  The locally installed model measured through `/api/tags` is `qwen2.5:1.5b`
  (1.5B, Q4_K_M, 986,061,892 bytes). That is the current live backend.
- Speech: browser Web Speech API for dictation. Server transcription route
  returns `503` because `resolveWhisperTarget()` always returns `null`.
- Data/training: Python scripts build SFT JSONL from licensed human datasets
  plus `data/my_examples.csv`. A separate English synthetic dataset pipeline
  generates rule-based samples. Fine-tuning is planned for Google Colab
  (`training/finetune_rikeai.ipynb`, `training/finetune_colab.py`); it has not
  been run in this audit.

### Request/flow map

```
Browser
  /login /signup /forgot-password /verify /reset-password
    -> AuthProvider (Supabase browser client + cookies)
  / (AuthGate -> AppShell -> useRikeApp)
    -> HttpChatService -> POST /api/chat/stream (SSE)
                            -> auth check (Supabase server client)
                            -> maintenance check (app_control table)
                            -> prompt builder (src/lib/ai/prompt.ts)
                            -> Ollama /api/chat (local)
    -> LocalStorageService -> window.localStorage ("rike.v1.*")
    -> VoicePad -> browser SpeechRecognition; /api/transcribe (disabled)
  /admin (AuthGate -> AdminPanel)
    -> /api/admin/{overview,users,models,plans,control} -> requireSuperAdmin
                            -> Supabase service-role client
  /api/bootstrap (signed-in) -> app_control, ai_models, plans, user_plans, user_roles
  /api/public-control (public) -> app_control (signup/maintenance flags)
  /api/account/delete (signed-in) -> protected-account guard -> Admin API deleteUser
  /auth/callback -> code exchange -> redirect
  Proxy (src/proxy.ts -> src/lib/supabase/proxy.ts)
    -> session refresh, route guards, API 401 for signed-out requests
```

### Supabase objects (from migrations)

| Migration | Objects |
| --- | --- |
| `20261227134500_super_admin_roles.sql` | `public.user_roles`, RLS select-own, triggers that protect `super_admin` role row and auth user (no delete, ban, email change, demote) |
| `20261227150000_admin_control.sql` | `public.plans` (free/pro/business), `public.user_plans`, `public.ai_models` (4 models), `public.app_control`, default-plan trigger on signup, RLS policies, grants |
| `20261227160000_live_models.sql` | Renames `rike-demo-1` to `rike-live-1`, updates model descriptions |

Note: the migration inserts plan prices (Pro 499 BDT, Business 1499 BDT) and a
Super Admin email in the docs. These are data in the repo, not audit estimates.

## 3. Dependency inventory

### Node runtime dependencies (`package.json`)

| Package | Version | Use |
| --- | --- | --- |
| `next` | 16.5.3 | Framework (App Router, Route Handlers, proxy) |
| `react`, `react-dom` | 19.3.1 | UI |
| `@supabase/ssr` | ^0.12.7 | Cookie-based Supabase clients (browser/server/proxy) |
| `@supabase/supabase-js` | ^2.121.0 | Supabase auth/data/admin client |
| `clsx` | ^2.1.1 | Class names |
| `lucide-react` | ^1.96.0 | Icons |
| `react-markdown` | ^10.1.0 | Markdown rendering |
| `remark-gfm` | ^4.0.1 | GFM tables/lists |
| `rehype-highlight` | ^7.0.2 | Code highlighting |
| `highlight.js` | ^11.13.0 | Highlight styles/theme |

### Dev dependencies

`typescript` ^5, `@types/node` ^20, `@types/react` ^19, `@types/react-dom` ^19,
`eslint` ^10, `eslint-config-next` 16.5.3, `tailwindcss` 4.3.3,
`@tailwindcss/turbopack` 4.3.3.

### Python tooling (scripts; no lockfile or `requirements.txt`)

- Standard library: `ast`, `csv`, `json`, `gzip`, `hashlib`, `sqlite3`,
  `subprocess`, `urllib`, `zipfile`, `pathlib`.
- Third-party imports found in scripts: `pyarrow` (parquet reading),
  `pymupdf` (PDF import). Training script installs pinned packages on Colab:
  `transformers==4.51.3`, `datasets==3.5.0`, `peft==0.15.2`,
  `bitsandbytes==0.51.0`, `accelerate==1.6.0`, `trl==0.16.1`.

### Services

- Supabase Auth + Postgres (linked; secrets only in `.env.local`).
- Supabase Admin API (service-role key, server only).
- Local Ollama (no auth, loopback only).
- Browser Web Speech API (vendor-dependent speech recognition).
- No deployment files found (no Dockerfile, CI workflow, `vercel.json`, or
  deploy script). No Vercel config is present.

## 4. Entry points and routes

| Path | Type | Notes |
| --- | --- | --- |
| `/` | Page | Auth-gated chat (`AppShell`) |
| `/admin` | Page | Auth-gated `AdminPanel`; API routes enforce `super_admin` |
| `/login`, `/signup`, `/forgot-password`, `/verify`, `/reset-password` | Pages | Supabase Auth with email OTP and OAuth buttons |
| `/auth/callback` | Route Handler | Code exchange, safe `next` redirect |
| `POST /api/chat/stream` | Route Handler (SSE) | Auth + maintenance + Ollama stream; `maxDuration = 120` |
| `GET /api/bootstrap` | Route Handler | Models, plans, user plan, app control; fallback payload |
| `GET /api/public-control` | Route Handler (public) | Signup/maintenance flags |
| `GET, POST /api/transcribe` | Route Handler | Always 503 because server transcription is disabled |
| `POST /api/account/delete` | Route Handler | Protected-account guard, Admin API delete, sign out |
| `GET, PATCH /api/admin/control` | Route Handler | Super Admin only |
| `GET, POST, PATCH, DELETE /api/admin/models` | Route Handler | Super Admin only |
| `GET /api/admin/overview` | Route Handler | Counts for users, roles, models, plans |
| `GET, POST, PATCH /api/admin/plans` | Route Handler | Super Admin only |
| `GET, PATCH /api/admin/users` | Route Handler | Plans, roles, ban/unban |
| `src/proxy.ts` | Proxy (middleware) | Session refresh and route protection |
| `scripts/setup-super-admin.mjs` | CLI | Idempotent Super Admin account/role setup (uses secret key) |

Root files: `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`,
`package.json`, `package-lock.json`, `.env.local`, `.env.example`, `README.md`,
`AGENTS.md`, `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`.

## 5. Existing features (observed in code and docs)

- Auth: email/password signup and login, 6-digit OTP verification, password
  reset, OAuth sign-in and identity linking (Google, GitHub, Apple, Microsoft),
  change password, log out, log out all devices, delete account, account
  settings, protected Super Admin handling.
- Chat UI: sidebar with date grouping, search, rename, delete; streaming replies
  with stop; edit user message and regenerate; retry on error; feedback
  up/down; Markdown and code blocks with copy; side panel for code/document/
  HTML preview; attachments UI (pick, drag/drop, paste, previews, limits
  6 files / 10 MB); light/dark/system themes; English/Bangla UI; memory notes;
  model picker; responsive layout.
- Voice: browser dictation with audio meter and transcript insertion.
- Admin: overview, users (role/plan/ban), models CRUD, plans CRUD, app control
  (maintenance, signup, voice, attachments, limits, announcement).
- Server: chat streaming through local Ollama, prompt assembly from settings,
  history, attachments metadata, and memory.
- Data/training: licensed-source download, conversion, dedup, held-out eval
  split, SFT JSONL build, base-model eval script, Colab QLoRA trainer,
  English rule-based dataset pipeline with validation/checkpointing.

## 6. Data and model status (measured)

### Main SFT dataset (`data/`)

Measured by reading files on 2026-12-27:

| File | Rows | Size |
| --- | --- | --- |
| `data/train.jsonl` | 58,078 | 105 MiB |
| `data/validation.jsonl` | 6,454 | 12 MiB |
| `data/eval/eval_full.jsonl` | 6,190 | — |
| `data/eval/eval.jsonl` | 37 | — |
| `data/raw/` | — | 292 MiB |
| `data/processed/` | — | 235 MiB |

Train sources measured: aya 2,469; banglaquad 14,725; bquad 9,884; dolly
13,489; gsm8k 6,718; mbpp 418; oasst2 4,840; tydiqa 5,497; user 38.
Train languages: bn 27,450; en 30,590; und 38. Eval_full sources: oasst2 234;
gsm8k 1,319; mbpp 500; tydiqa 553; aya 117; bquad 515; banglaquad 2,952.
`data/processed/build_report.txt`: user rows kept 40, licensed rows 66,083,
duplicates removed 1,591, train 58,078, validation 6,454, eval held out 6,190,
no CSV errors.

`data/my_examples.csv` has 40 user-written Q/A rows. `data/processed/pdf_validation.txt`
reports one open note: item 37 still contains `[creator's name]`.

### English dataset (`datasets/english/`)

- Target: 600,000. Measured unique valid rows: 10,271 (1.7% of target).
- `complete: false`; checkpoint `next_batch: 7`, `next_index: 152`.
- Validation report: 0 errors in 10,271 rows, 32 categories, 0 missing
  categories. Largest category: Mathematics (5,963).
- Source label is `self-generated`; generation code is rule-based/templated and
  runs Python/JS/SQLite for code and SQL checks.

### Base-model eval

`data/eval/base_summary.txt`: model `qwen2.5:1.5b`, 23 items, 18 auto-scored,
7 auto-score hits, 0 errors. OASST2 items are not auto-scored. This is a small
local sanity check, not a release benchmark.

### Model and training docs

- Planned fine-tune base: `Qwen2.5-7B-Instruct` (Apache-2.0).
- Current live model: local `qwen2.5:1.5b` (Apache-2.0).
- `docs/MODEL.md` states the serving rule: self-hosted open-weight model only,
  no third-party AI APIs for serving or training answers.
- Fine-tuning has not been run in this audit (no GPU on this PC per docs;
  Colab notebook exists but was not executed).

## 7. What can be preserved

1. Next.js App Router application structure, route handlers, and proxy guards.
2. Typed `ChatService` / `StorageService` interfaces and component/UI layer.
3. Supabase auth flows, RLS model, and protected Super Admin triggers.
4. Admin panel and its API routes with server-side `super_admin` checks.
5. Local Ollama provider path and prompt builder (self-hosted inference rule).
6. i18n dictionaries (English and Bengali) and theme bootstrap.
7. Supabase migrations as the database baseline.
8. Python licensed-data pipeline, held-out eval split, and built SFT files.
9. English dataset pipeline (validation, dedup, checkpointing) as a reusable
   quality tool, while keeping its incomplete status explicit.
10. Existing documentation in `docs/` (with the drift noted below corrected
    in a later step).

## 8. Technical debt and gaps

### Tests and verification

- No automated tests exist: no test files, no test script in `package.json`, no
  test framework dependency, no CI configuration. Current "tests" are manual
  checks described in `README.md` plus lint/typecheck/build.
- No regression suite for chat streaming, auth guards, admin APIs, storage, or
  dataset validation.

### Tooling and repository hygiene

- The folder is not a Git repository (`git status` fails: no `.git`). There is
  no version history, branch protection, or rollback path.
- Lint fails with 2 errors (`@next/next/no-html-link-for-pages`) in
  `src/components/Sidebar.tsx:318` and `src/components/admin/AdminPanel.tsx:415`.
- Build warns that Next.js inferred the workspace root as the parent folder
  because `../package-lock.json` exists; `turbopack.root` is not set.
- Stray files in the workspace: Office lock file
  `~$KE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `tsconfig.tsbuildinfo`, `.tmp/`,
  and parent-folder `package-lock.json`. `.next/` and `.tmp/` are gitignored,
  but there is no Git history to enforce it.
- `.tmp/` holds ad-hoc Colab/setup scripts and binary test files not tracked
  or documented.
- Python has no `requirements.txt`/lockfile. `training/import_examples_pdf.py`
  hard-codes an absolute Windows path to a PDF outside the repo.
- `training/download_sources.py` still lists `cot_bangla.jsonl` (excluded
  later as AI-drafted), so an excluded source may be downloaded unnecessarily.

### Documentation drift

- `README.md` still describes "Phase 1: web frontend only", `MockChatService`,
  no backend, no auth, and no tables. The code now has Supabase Auth, a live
  Ollama chat route, admin panel, and migrations.
- `docs/API.md` describes `NEXT_PUBLIC_API_BASE_URL`, `/api/chat`,
  `/api/chat/regenerate`, and `{API_BASE_URL}/api/conversations`. The actual
  frontend calls internal Next.js routes (`/api/chat/stream`) and still uses
  `LocalStorageService`; the external backend endpoints do not exist in this
  repo.
- `docs/API.md` says Phase 1 does not create/read Supabase tables, but auth
  and admin code do read/write `user_roles`, `plans`, `ai_models`, `user_plans`,
  `app_control`.
- `docs/AUTH_SETUP.md` notes that Supabase Free-plan projects may not edit
  email templates without custom SMTP, so OTP delivery may currently be a
  confirmation link until SMTP is configured. This was not verified against
  the live project in this audit.
- `training/finetune_rikeai.ipynb` exists and was not inspected in this audit.

### Dataset and model

- English dataset is far from target (10,271 / 600,000) and heavily weighted
  to Mathematics (5,963 of 10,271).
- `data/my_examples.csv` still has the `[creator's name]` placeholder in the
  answer for "Who created you?".
- Base eval is 7/18 auto-scored hits on a 23-item sample; it cannot support
  quality or parity claims.
- Bengali licensed chat data is smaller than English; Banglish and follow-up
  style depend mostly on the 40-row user CSV.
- Training dependencies are not installed/verified locally, and the Colab
  notebook/training run is unverified.

## 9. Risk register

Severity: H = high, M = medium, L = low.

| ID | Risk | Severity | Evidence / impact | Suggested mitigation (later step) |
| --- | --- | --- | --- | --- |
| R1 | No version control | H | `git status` fails; no branch, diff, or rollback safety | Initialize Git and commit a clean baseline before code changes |
| R2 | No automated tests | H | Zero test files/scripts; regressions in auth, chat, admin, storage cannot be detected automatically | Add a minimal test runner and focused tests for guards, prompt builder, storage, SSE parsing, dataset validators |
| R3 | Secret key handling | H | `SUPABASE_SECRET_KEY` in `.env.local`; used by server routes and `scripts/setup-super-admin.mjs`; if leaked, full Admin API access | Keep key server-only, never log/commit it, rotate if exposed, restrict who can run scripts |
| R4 | Local storage holds chat content unencrypted | M | All conversations, memory, settings are in `localStorage` under `rike.v1.*`; same-origin XSS or shared browser profile can read them | Move storage to authenticated Supabase tables with RLS; document device-level exposure |
| R5 | Unauthenticated speech/voice data path | M | VoicePad uses browser SpeechRecognition and calls `/api/transcribe` (currently 503). Browser speech implementations may send audio to the browser vendor's service | Confirm vendor behavior; make server transcription local or keep it disabled; state clearly in UI |
| R6 | Chat endpoint has no rate limit or body size cap | M | Signed-in users can send unbounded history to Ollama with 120s max duration; can exhaust local model | Add request size limits, per-user rate limits, and timeouts |
| R7 | Prompt injection through user history/memory | M | Client sends full history and memory; system prompt cannot fully prevent misuse | Add server-side validation/limits and moderation policy; never grant tools from untrusted text |
| R8 | Dormant third-party provider code | M | `provider.ts` contains OpenAI/Groq/OpenRouter/Gemini model maps and OpenAI-compatible streaming; `resolveProvider()` is hard-coded to Ollama, `resolveWhisperTarget()` returns null | Keep hard-coded local path; remove or guard unused provider branches to prevent accidental enabling |
| R9 | New OpenAI-compatible client exists but must not be enabled | L | Risk of future change flipping `resolveProvider()` to a hosted key | Add a unit test asserting the provider is Ollama/local only |
| R10 | Data provenance and share-alike attribution | M | `SOURCES.md` lists Dolly under CC BY-SA 3.0 (attribution/share-alike), plus Apache-2.0/MIT/CC-BY datasets; OASST2/Aya may contain personal text | Keep attribution file current; review PII and license obligations before release or redistribution |
| R11 | English synthetic dataset rule-based/incomplete | M | 10,271 / 600,000; math-heavy; `complete: false`; generated by templates, not human data | Do not present as finished; keep it separate from licensed-human training claims |
| R12 | Placeholder in user CSV | L | "Who created you?" answer has `[creator's name]` | Owner replaces it; rebuild data later |
| R13 | Lint failure | L | 2 errors in `Sidebar.tsx` and `AdminPanel.tsx` (use `<a>` for `/`) | Replace with `next/link` in a later code step |
| R14 | Build root warning | L | Parent `../package-lock.json` causes Next.js to infer parent workspace root | Set `turbopack.root` or remove parent lockfile in a later config step |
| R15 | Docs describe a different architecture | M | README and `docs/API.md` disagree with current auth/live/admin implementation | Update docs to match code before external handoff |
| R16 | No deployment/CI configuration | M | No Dockerfile, CI, or deployment config found | Define deployment target and CI checks later |
| R17 | Protected Super Admin single point | L | One protected account; email fixed by DB trigger; password must be set via reset flow | Document recovery procedure; keep triggers and backup access |
| R18 | Hard-coded external PDF path and ad-hoc scripts | L | `training/import_examples_pdf.py` points to a user desktop path; `.tmp/` has undocumented scripts | Move inputs under repo/data or document path parameter |
| R19 | Supabase Free-plan OTP template restriction | M | Docs state templates may not include `{{ .Token }}` without custom SMTP, so signup email may be a link instead of a code | Verify project email settings; configure SMTP or plan as needed |
| R20 | Local Ollama has no auth | L | Loopback service at 11434; other local processes/users on the machine can query it | Keep loopback binding; consider local firewall/user isolation |

## 10. Baseline test and check report

All commands ran from the project root on 2026-12-27. No source or data file
was written by these checks.

| Check | Exact command | Outcome |
| --- | --- | --- |
| ESLint | `npm run lint` | **Failed (exit 1)**: 2 errors, 0 warnings — `Sidebar.tsx:318:9` and `AdminPanel.tsx:415:11` `@next/next/no-html-link-for-pages` |
| TypeScript | `npx tsc --noEmit` | **Passed (exit 0)** |
| Production build | `npm run build` | **Passed (exit 0)**: compiled in 43s; 20 routes generated; proxy present. Warning: workspace root inferred as parent due to `../package-lock.json` |
| Python syntax | AST parse of all 30 `.py` files (read-only, `python -B`) | **Passed**: 30 OK, 0 syntax failures |
| Dataset counts | Read-only count of JSONL rows/sources/languages | **Measured**: train 58,078; validation 6,454; eval_full 6,190; eval 37; English 10,271; matches existing reports |
| English dataset validation report | Read `english_validation_report.json` and count categories | **Consistent**: 10,271 valid unique, 0 errors, 32 categories, `complete_target_reached: false` |
| Ollama reachability | `curl -s -m 3 http://127.0.0.1:11434/api/tags` | **Reachable**: `qwen2.5:1.5b` installed (986,061,892 bytes) |
| Git status | `git status --short` | **Not a git repository** |
| Automated tests | none exist | **Not available**: no test files, no test script, no test framework |

### Not checked in this audit

- No dev server or browser end-to-end checks were run (no UI behavior verified).
- No Supabase live queries or auth flows were exercised (would touch live data).
- `python datasets/english/pipeline/run.py --validate-only` was not run because
  it rewrites report/README files; existing reports were read instead.
- Fine-tuning, Colab notebook execution, and model quality benchmarking were not
  run.
- `.env.example` content was not inspected (read blocked by the file tool);
  `.env.local` variable names were listed with values redacted.

### Acceptance-criteria status for this step

- Inventory, architecture map, dependency inventory, risk register, and baseline
  report: complete.
- Existing verified functionality: no runtime behavior was changed; build and
  typecheck pass; lint has 2 pre-existing errors.
- No third-party AI inference/agent API added: yes.
- No invented data, price, availability, or duration: all figures are measured
  or copied from repo files.

## 11. Cost and resource record

- Paid services used in this audit: none (0 cost).
- Cloud GPU/Colab: not used.
- Local model request: no inference calls were sent; only `/api/tags` was read.
- Local storage/disk observed: `data/raw/` 292 MiB, `data/processed/` 235 MiB,
  `datasets/english/` 11 MiB, `data/train.jsonl` 105 MiB,
  `data/validation.jsonl` 12 MiB, installed Ollama model 986,061,892 bytes.
- Build time observed: 43s compile, 20 routes.
- Exact wall-clock duration of this audit was not measured; no duration is
  claimed.

## 12. Known limitations

- This audit is static plus read-only checks. It does not prove runtime
  correctness of auth, streaming, admin, or UI flows.
- Supabase schema state is inferred from migration files and docs; the live
  project was not queried.
- The training notebook and Colab configuration were not reviewed.
- No automated tests exist to establish a green regression baseline.

## 13. Security/privacy implications

- The service-role key is present server-side and is powerful; keep it out of
  client code, logs, screenshots, and commits.
- Chat history and memory are stored unencrypted in the browser. Clearing
  browser data removes them; deleting the account does not clear them from a
  device automatically.
- Admin APIs are protected by server-side role checks and DB triggers, but rely
  on the secret key being available only on the server.
- Voice input sends audio through the browser speech service; the server
  transcription route is disabled, but browser-side speech behavior is
  vendor-dependent and must be verified.
- Training data contains third-party licensed datasets and user-written
  examples; license attribution and any personal data in those datasets need
  review before redistribution or production use.

## 14. Next-prompt readiness

Recommended next steps, in order:

1. Initialize Git and commit this baseline (if the user approves).
2. Fix the two lint errors and the workspace-root warning.
3. Add a minimal test setup and regression tests for existing verified behavior
   (auth guards, admin guard, prompt builder, SSE client, localStorage service,
   dataset validators).
4. Align README and `docs/API.md` with the current implementation.
5. Verify Supabase email OTP/SMTP settings and live RLS behavior.
6. Decide the next product increment only after the baseline tests exist.

## Files changed in this step

- Added `docs/REPOSITORY_AUDIT.md` (this document).
- No code, configuration, dataset, or existing documentation was modified.
