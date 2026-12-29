# RIKE-AI Complete Project Audit

**Scope:** Static review of the repository currently present in the workspace. This report describes source and configuration, not a live deployment certification.

## Executive summary

RIKE-AI is a single-repository, modular-monolith web application built with Next.js App Router, React, TypeScript, and Tailwind CSS. Its product runtime includes authentication, a chat interface, same-origin APIs, Supabase integration, optional local web search through SearXNG, and local model inference through Ollama. Offline Python tooling covers dataset preparation, tokenizer research, evaluation, and experimental training workflows.

The project has broad functionality and substantial design, security, data-governance, and feature documentation. The working model path is designed for self-hosted Ollama; the repository does not demonstrate that RIKE-AI has trained or owns production-quality model weights. Training scripts and prototypes must be distinguished from a released RIKE-AI model.

This audit is based on source inspection, project configuration, migrations, and existing documentation. No application files were changed for the audit except this report. The current worktree contained numerous tracked modifications and untracked files when inspected; these were left untouched. Their authorship and relationship to earlier work cannot be established by this audit.

## Languages, frameworks, and tools

| Area                           | Observed technologies                                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Web UI and server              | TypeScript, React 19, Next.js 16 App Router and Route Handlers                                                                          |
| Styling                        | Tailwind CSS 4, project CSS variables and styles                                                                                        |
| Database/auth client           | Supabase JS and Supabase SSR packages; PostgreSQL schema and migrations                                                                 |
| Markdown and code display      | `react-markdown`, `remark-gfm`, `rehype-highlight`, `highlight.js`                                                                      |
| Other runtime packages         | `@huggingface/tokenizers`, `clsx`, `lucide-react`                                                                                       |
| Development/build              | Node.js/npm, TypeScript, ESLint, Prettier, Next.js build tooling                                                                        |
| Offline data and model tooling | Python, JSON/JSONL, CSV, notebooks; selected scripts use PyMuPDF/PyArrow and the attachment requirements include `pypdf` and `openpyxl` |
| Local search service           | SearXNG, configured through Docker Compose                                                                                              |
| Tests/checks                   | Node.js test scripts, Python `unittest`, SQL tests, and repository-specific check scripts                                               |

The authoritative JavaScript dependency declarations are in `package.json` and `package-lock.json`. Python dependencies are not consolidated into one complete lockfile: the repository has a small attachment requirements file and training notebooks/scripts with their own dependency assumptions.

## Architecture and request flow

The repository follows a modular-monolith shape; the web UI and backend routes live in one Next.js project. Offline training/data tooling is kept in separate top-level directories and is not part of the normal web request path.

```text
Browser
  ├─ Next.js pages and React components
  ├─ Auth/session through Supabase SSR/browser clients
  ├─ Chat service ── POST /api/chat/stream (streaming response)
  │                    ├─ session/control checks and context assembly
  │                    ├─ optional local SearXNG search
  │                    └─ model adapter/gateway ── local Ollama
  ├─ Conversation service ── /api/v1/* ── Supabase Postgres
  ├─ Account/admin/attachment/memory APIs ── server-side domain modules
  └─ Browser settings and memory storage

Offline workspace
  ├─ data/, datasets/ ── source datasets, manifests, evaluation artifacts
  ├─ training/ ── preparation, tokenizer, evaluation, and experimental training
  └─ scripts/, tests/, docs/, supabase/
```

Main boundaries visible in source:

- `src/app/` contains pages, layouts, and route handlers.
- `src/components/` contains chat, settings, sidebar, auth, and admin UI.
- `src/lib/services/` contains chat and storage abstractions/adapters.
- `src/lib/ai/` contains prompt/context assembly, model gateway and adapter, history, summary, and tokenizer-related code.
- `src/lib/auth/`, `src/lib/admin/`, `src/lib/supabase/`, and `src/lib/backend/` contain server/client auth, authorization, Supabase, and HTTP support.
- `src/lib/attachments/`, `src/lib/memory/`, `src/lib/conversations/`, `src/lib/telemetry/`, and `src/lib/webSearch/` hold domain modules.
- `supabase/migrations/` and `supabase/tests/` contain database changes and SQL checks.
- `training/`, `datasets/`, `data/`, and `scripts/` contain offline research, data processing, evaluation, and checks.

## Frontend and user-facing features

Source and documentation show these implemented areas:

- Responsive chat shell, conversation sidebar/search, settings, themes, Markdown/code rendering, and English/Bengali interface strings.
- Streaming chat UI with stop, retry, edit/regenerate, and feedback controls.
- Authentication pages and flows for login, signup, verification, password recovery/reset, and callback handling. OAuth providers are presented in the UI; provider configuration and successful live sign-in depend on Supabase setup.
- Conversation persistence through API services, with tenant-aware ownership checks, revision-aware snapshot writes, pagination, and archive/delete operations.
- Attachment UI and server routes for upload/read/delete, policy checks, metadata, private storage, and supported text extraction. The repository documents the scanner default as `not_configured`; this is not evidence of malware scanning.
- Browser-local settings and memory support, plus memory APIs/modules.
- Voice dictation using browser speech facilities. The server transcription route exists, but a local transcription backend is not established by the reviewed configuration; see `src/app/api/transcribe/route.ts` before treating server transcription as available.
- Admin UI and APIs for overview, users, models, plans, telemetry, and application controls, guarded by server-side admin checks.
- Optional web search via a local SearXNG service. Search result availability depends on that service and its upstream search engines.

Feature presence in source does not prove production availability, correct external configuration, or successful end-to-end behavior.

## Backend APIs and integration points

Route handlers are under `src/app/api/`. The repository includes:

| Route family                                          | Purpose from source structure and documentation                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `/api/chat/stream`                                    | Authenticated streaming chat path to the configured local model runtime                           |
| `/api/v1/tenants/current`, `/api/v1/conversations/**` | Tenant resolution and conversation/message persistence and management                             |
| `/api/attachments/**`                                 | Attachment upload, metadata/content access, and deletion                                          |
| `/api/memory/**`, `/api/settings`                     | Memory and settings-related endpoints                                                             |
| `/api/bootstrap`, `/api/public-control`               | Client bootstrap and public application-control state                                             |
| `/api/health`, `/api/ready`                           | Health/readiness endpoints                                                                        |
| `/api/admin/**`                                       | Admin overview and user/model/plan/control/telemetry operations                                   |
| `/api/account/delete`                                 | Account deletion flow                                                                             |
| `/api/transcribe`                                     | Transcription endpoint; availability is conditional and should not be assumed from route presence |

Supabase is the auth/database integration. Ollama is the local inference integration. SearXNG is an optional local search integration. No production dependency on a hosted AI inference provider is declared in the reviewed app dependencies or environment template. The current model choice and hard local-runtime policy are described in `src/lib/ai/` and `docs/MODEL_ADAPTER.md` / `docs/MODEL.md`.

## Database and persistence

Supabase configuration and migrations live in `supabase/`. The migration set includes role/admin controls, model and plan records, tenant data, conversation persistence/management, persistent memory, and attachment pipeline schema. SQL tests cover tenant isolation and conversation search structure.

The repository's current persistence design distinguishes:

- Supabase Auth for identity/session.
- Supabase Postgres for tenant-scoped conversation and message records and administrative/control data.
- Browser `localStorage` for selected user settings and memory behavior, as described in the feature docs and service modules.
- Private attachment storage through the attachment store path, with local fallback behavior documented when the database/bucket is unavailable.

Migrations establish intended schema and policies. This audit did not connect to Supabase or inspect the live project, so it cannot confirm which migrations are deployed, live RLS behavior, bucket configuration, SMTP/OAuth configuration, or real account data.

## Model and training infrastructure

### Runtime

The application code is structured around a model adapter/gateway and an Ollama adapter. `.env.example` documents `OLLAMA_BASE_URL` with a loopback default. The product runtime is intended to use self-hosted local inference, not third-party inference APIs. Actual model availability, Ollama health, model name/version, response quality, hardware capacity, and latency were not probed in this audit.

### Offline research and training

The repository includes Python tooling for source preparation and governance, dataset quality/profile checks, tokenizer experiments and benchmarking, architecture/pretraining prototypes, continued pretraining, distributed-training experiments, supervised fine-tuning preparation, preference data workflows, and Phase 6 conversation readiness. Experimental tokenizer artifacts and evaluation fixtures are checked into the tree.

These artifacts demonstrate development work and preparation, not a completed production training pipeline or a capable original model. Project documentation explicitly notes unresolved legal/PII/data approval gates and that Phase 6 preparation is not a training result. Dataset licensing, provenance, PII, split leakage, and representativeness remain material governance concerns and must be resolved before training or redistribution.

## Dependencies and configuration

- Node dependencies are declared in `package.json`; the package lock is present.
- Python is used by training and data scripts. `requirements-attachments.txt` lists attachment extraction packages; training dependencies are also described in scripts/notebooks. A single reproducible Python environment lock was not identified in the root inventory.
- `.env.example` lists public Supabase settings, a server-only Supabase secret, local Ollama URL, and local SearXNG URL. It warns against putting secrets in `NEXT_PUBLIC_` variables and against adding hosted AI keys.
- `.env.local` exists in the workspace and is ignored by Git. This report intentionally does not inspect or reproduce its values.
- `docker-compose.web-search.yml` and `searxng/` describe the optional search service.
- `.github/workflows/ci.yml` is present. Its existence does not establish that CI currently passes or that it has run against this snapshot.

## Test and verification inventory

The repository has extensive test/check commands declared in `package.json`, including auth, API contracts, adapters, context assembly, conversation persistence/management, streaming transport, attachments, telemetry, web search, UI/accessibility, data governance, tokenizer experiments, training prototypes, and readiness checks. SQL tests are also present.

**No test, lint, typecheck, build, live service probe, or external integration check was run for this audit.** Therefore this report makes no claim that the current worktree passes those checks. Existing recorded test outcomes in other documents describe their recorded runs and should not be treated as a fresh result for the current modified worktree.

## Incomplete, conditional, and unverified areas

1. **Live service validation:** Supabase, Ollama, SearXNG, OAuth, SMTP, and any deployment target were not contacted. Their availability and configuration are unverified.
2. **Model ownership and quality:** The runtime consumes an external open-weight model through local Ollama as documented. Training experiments and plans do not establish original RIKE-AI production weights or product-level answer quality.
3. **Training readiness:** Project docs identify unresolved source-rights/PII review, data coverage, and final training gates. No production training run is evidenced here.
4. **Voice transcription:** Browser dictation and server transcription are distinct capabilities. Verify the server route and runtime configuration before promising server-side transcription.
5. **Attachment scanning/extraction:** The documented scanner integration can be unconfigured; PDF/image OCR and broader extraction should not be inferred from the existence of attachment storage.
6. **Persistence UX:** `docs/CHAT_PERSISTENCE.md` notes that the sidebar does not expose a separate load-older control, although the client drains paginated history during hydration.
7. **External setup:** Auth providers, database migrations, storage bucket policies, environment variables, and local services require deployment/operator configuration.
8. **Documentation drift:** `README.md` includes an explicit note that some Phase 1 material is outdated. `docs/REPOSITORY_AUDIT.md` is an older audit and contains earlier implementation snapshots; use current source and the feature-specific docs when statements differ.
9. **Worktree state:** Many source, test, config, and documentation files were already modified, and numerous files were untracked at audit start. This report cannot attribute those changes or treat them as a clean baseline.

## Security and operational observations

- Server secrets must remain server-only. `.env.local` is ignored; do not copy secret values into reports, logs, screenshots, or client variables.
- Chat and admin routes depend on correct session, tenant membership, and super-admin checks. Migration policies and unit/contract tests are evidence of intended safeguards, not a substitute for live authorization tests.
- User messages, memory, attachments, and search snippets are untrusted input. The project has threat-model and attachment policy documentation; prompt and content handling remain security-sensitive.
- Local model and search URLs should remain restricted to trusted loopback/private infrastructure. Exposure or unsafe proxying can create SSRF and data disclosure risk.
- Dataset rights, attribution, and personal-data review need explicit resolution before republishing or using affected data for training.

## Key documentation map

- Product/setup overview: `README.md`, `CONTRIBUTING.md`
- Requirements and architecture: `docs/REQUIREMENTS.md`, `docs/adr/`
- Security: `docs/THREAT_MODEL.md`, `docs/AUTH_SECURITY.md`
- API and persistence: `docs/API.md`, `docs/CONVERSATION_API_V1.md`, `docs/CHAT_PERSISTENCE.md`, `docs/DATABASE_SCHEMA.md`
- Model and serving: `docs/MODEL.md`, `docs/MODEL_ADAPTER.md`, `docs/MODEL_STRATEGY.md`, `docs/MODEL_FEASIBILITY.md`
- Attachments, memory, search, telemetry: `docs/ATTACHMENT_PIPELINE.md`, `docs/PERSISTENT_MEMORY.md`, `docs/WEB_SEARCH.md`, `docs/OBSERVABILITY.md`
- Data and training: `docs/DATASET_GOVERNANCE.md`, `docs/TRAINING_DATA_PIPELINE.md`, `docs/TOKENIZER_RESEARCH.md`, `docs/PHASE6_CONVERSATION_READINESS.md`
- Earlier audit snapshot: `docs/REPOSITORY_AUDIT.md` (read with its date and recorded scope in mind)

## Conclusion

RIKE-AI has a substantial web application foundation and a broad set of modular features, tests, and engineering documents. Its current architecture is a single Next.js application with Supabase-backed identity/data APIs and local Ollama model serving, complemented by optional local search and offline Python research/training tooling. The main project-level gaps are live integration verification, clearly separating experimental training artifacts from production model capability, completing dataset governance gates, and maintaining documentation against the current implementation.
