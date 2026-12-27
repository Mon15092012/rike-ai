# RIKE-AI — Engineering Foundations and Workspace Decision

Date: 2026-12-27
Step: 05 (Monorepo and engineering foundations)

Update after Step 06: the backend skeleton added `npm run test:backend` (15
checks), shared API handler/log/error conventions, and CI now also runs the
Phase 1 regression suite and backend skeleton tests. See
`docs/BACKEND_SKELETON.md` for the backend record. The test and CI lists below
show the Step 05 baseline.

## 1. Workspace decision

The repository is a modular monolith: one Next.js app at the project root. The
existing boundaries are already clear (ADR-001). A physical monorepo split is
not justified now.

Reasons:

- One web client, one application backend, and one model gateway are deployed
  together for the MVP.
- Moving `src/` into `apps/web` and packages would break current paths,
  scripts, Next.js root detection, and test commands for no present gain.
- The model gateway and agent service have clear extraction triggers in the
  ADRs. Move them when a measured trigger exists, not before.

### Current area map

| Area | Path now | Boundary rule |
| --- | --- | --- |
| Web frontend | `src/app` (pages), `src/components`, `src/lib/i18n.ts`, `src/app/globals.css` | UI calls hooks and typed services only. No model provider call. |
| Application backend | `src/app/api/**/route.ts`, `src/proxy.ts`, `src/lib/auth`, `src/lib/admin`, `src/lib/control`, `src/lib/supabase` | Server-only secret use. Route handlers call domain modules only. |
| Shared contracts | `src/lib/types.ts`, `src/lib/services/chat.ts`, `src/lib/services/storage.ts`, `src/lib/control/types.ts` | No React, DOM, or secret imports. |
| AI services and model gateway | `src/lib/ai/*`, chat route stream adapter | Only this boundary calls the inference runtime. Local Ollama only. |
| Data and training | `training/`, `datasets/`, `data/`, `scripts/` | Offline tools. Not imported by the Next.js runtime. |
| Infrastructure | `supabase/migrations/`, `.github/workflows/`, `next.config.ts`, `.env.example` | Schema, CI, build config, env template. |
| Documentation | `docs/`, `README.md`, `CONTRIBUTING.md` | Requirements, ADRs, threat model, setup. |

### When to split later

- Model gateway: a second client platform or a second inference runtime needs
  an independent service boundary (ADR-002).
- Agent service: Phase 3 starts with a separate permissioned service (ADR-005).
- Native clients: Phase 4 starts after the HTTP/SSE contract is stable
  (ADR-006).
- Data plane: add a job runner only when the manifest and data volume need it
  (ADR-004).

## 2. Tools added

- Prettier `^3.10.3` (dev dependency) with `.prettierrc.json`,
  `.prettierignore`, and `.editorconfig`.
- ESLint config unchanged. Two pre-existing `<a href="/">` lint errors were
  fixed by using `next/link`.
- `package.json` scripts added: `typecheck`, `format`, `format:check`,
  `verify`. Existing `dev`, `build`, `start`, and `lint` scripts are kept.
  `lint` now uses `eslint .` for an explicit target.
- `next.config.ts` sets `turbopack.root` to `process.cwd()` to silence the
  parent lockfile workspace-root warning. Build still runs from the project
  root.
- `.env.example` now lists only current variables: Supabase public URL/key,
  server secret key with legacy alias comment, and local `OLLAMA_BASE_URL`.
  Hosted AI key names were removed from the template.
- `.gitignore` keeps `.env*` ignored and adds `!.env.example` so the template
  can be committed.
- `CONTRIBUTING.md` and `.gitmessage` define setup, checks, and Conventional
  Commit rules.
- `.github/workflows/ci.yml` runs format check, lint, typecheck, existing
  tests, and build on push, pull request, and manual dispatch. It uses
  placeholder public env values only and no secrets. No live Supabase or model
  call is made.
- Existing checks kept and wired into CI: `test:auth` (5 Node tests),
  `test:conversation-contract` (6 Node tests), `test:context` (10 Node tests),
  `test:chat-shell`, `check:schema` (10-table RLS contract), and
  `test:tokenizer` (6 Python tests).

## 3. Commands

| Command | Purpose |
| --- | --- |
| `npm run format` | Write Prettier formatting to tracked code/config |
| `npm run format:check` | Check formatting without writes |
| `npm run lint` | ESLint over the repo |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Next.js production build |
| `npm run verify` | Format check, lint, typecheck, and build in order |
| `npm run test:auth` | Auth redirect and protected-role tests |
| `npm run test:conversation-contract` | Conversation API contract tests |
| `npm run test:context` | Context assembly tests |
| `npm run test:chat-shell` | Chat shell contract tests |
| `npm run check:schema` | Core tenant schema contract check |
| `npm run test:tokenizer` | Tokenizer unit tests |

## 4. Environment template

Copy `.env.example` to `.env.local` and fill private values. Required:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY` (server only; never prefix with `NEXT_PUBLIC_`)

Optional: `OLLAMA_BASE_URL`, default `http://127.0.0.1:11434`. Keep it on
loopback unless a private gateway is approved. Do not add hosted AI keys.

Legacy aliases accepted in code: `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY`. Prefer the current names.

## 5. CI workflow

Workflow file: `.github/workflows/ci.yml`.

- Trigger: `push`, `pull_request`, `workflow_dispatch`.
- Runner: `ubuntu-latest`, Node.js 24, npm cache.
- Steps: `npm ci`, `format:check`, `lint`, `typecheck`, `test:auth`,
  `test:conversation-contract`, `test:context`, `test:chat-shell`,
  `check:schema`, `test:tokenizer`, `build`.
- Permissions: read-only repository contents. No secrets are passed.
- `timeout-minutes: 15` is a CI guard, not a product claim.

This folder is not a Git repository, so the workflow has not run on GitHub.
The same steps were run locally where possible.

## 6. Commit convention

Use Conventional Commit subjects (`feat`, `fix`, `docs`, `test`, `refactor`,
`chore`, `ci`, `build`), imperative mood, 72 characters or fewer, with the
reason in the body. Set the template after Git is initialized:

```bash
git config commit.template .gitmessage
```

Full rules are in `CONTRIBUTING.md`.

## 7. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| AC-01 | Workspace decision is recorded and maps all areas without moving files. | Doc review | Workspace doc names web, backend, contracts, AI, data, infrastructure, docs, and split triggers. |
| AC-02 | Formatting is configured and passes. | `npm run format:check` | Exit 0. |
| AC-03 | Lint passes with no errors. | `npm run lint` | Exit 0. |
| AC-04 | Typecheck passes. | `npm run typecheck` | Exit 0. |
| AC-05 | Production build passes and root warning is gone. | `npm run build` | Exit 0; no parent lockfile root warning. |
| AC-06 | Env template has no hosted AI keys and no real secrets. | File review | Only current vars and comments; `SUPABASE_SECRET_KEY` empty. |
| AC-07 | Commit convention and CI files exist. | File review | `CONTRIBUTING.md`, `.gitmessage`, `.github/workflows/ci.yml` exist. |
| AC-08 | Existing workflows are not broken. | Script and route review | `dev`, `build`, `start`, `lint` remain; app routes unchanged; 20 routes build. |
| AC-09 | No third-party AI inference or agent API is added. | Source review | No provider code change; no hosted AI key in template or CI. |
| AC-10 | No invented result, price, availability, or duration. | Review | Only measured values and config choices; no product prices or uptime claims. |
| AC-11 | Existing tests pass. | `npm run test:auth`, `npm run test:conversation-contract`, `npm run test:context`, `npm run test:chat-shell`, `npm run check:schema`, `npm run test:tokenizer` | All exit 0. |

## 8. Known limitations

- No Git repository or commit history exists yet. CI and the commit template
  are files only until Git is initialized.
- At Step 05, existing tests covered auth redirect/role rules, the conversation
  contract, context assembly, chat shell contract, the tenant schema contract,
  and tokenizer prompts. Later steps added more suites; see
  `docs/BACKEND_SKELETON.md` and CI. Live chat generation, live RLS, and browser
  end-to-end flows remain unverified.
- Prettier check ignores docs, data, training, Supabase SQL, public assets, and
  env files.
- The CI build uses placeholder public Supabase values. It does not test live
  auth or Supabase.
- The README still has older Phase 1 details; a short status note was added.

## 9. Cost and resource record

- Paid services: none. Cost: 0.
- New dev dependency: Prettier only. `npm install` reported 0 vulnerabilities.
- Cloud model calls or GPU: none.
- No duration claim is made.
