# Contributing to RIKE-AI

This guide covers local setup, checks, and commit rules. See
`docs/ENGINEERING_FOUNDATIONS.md` for the workspace decision.

## 1. Setup

Requirements: Node.js 24, npm 11, and a local Ollama server for live chat.

```bash
npm install
cp .env.example .env.local   # then fill private values
npm run dev
```

Do not paste real keys into docs, issues, chat, or commits. Do not add hosted
AI provider keys. Chat must resolve to the local Ollama model.

## 2. Checks

Run these before you send a change:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run build
```

Or run all four in order:

```bash
npm run verify
```

To format code and config files:

```bash
npm run format
```

`npm run format` uses Prettier. `.prettierignore` excludes data, training,
Supabase SQL, public assets, docs, env files, and generated output.

## 3. Commit conventions

Use short Conventional Commit subjects. Use the imperative mood. Keep the
subject at or below 72 characters. Put the reason in the body.

| Type       | Use for                             |
| ---------- | ----------------------------------- |
| `feat`     | New user-visible behavior           |
| `fix`      | Bug fix                             |
| `docs`     | Documentation only                  |
| `test`     | Tests only                          |
| `refactor` | Code change with no behavior change |
| `chore`    | Tooling, deps, or housekeeping      |
| `ci`       | CI workflow changes                 |
| `build`    | Build or packaging changes          |

Example:

```text
feat: add request size limit to chat route

Limit the body and history size so one signed-in user cannot exhaust the local
model. Add route tests for 413 and 429 responses.

Checks: npm run verify
```

Rules:

- One logical change per commit.
- Do not commit secrets, `.env.local`, private prompts, or real user data.
- Do not claim a test or check passed unless you ran it.
- Do not mix a large format pass with a behavior change.
- Reference the requirement or ADR ID when one applies.

The folder is not yet a Git repository. When Git is started, set the template:

```bash
git config commit.template .gitmessage
```

## 4. Branches and review

- Keep each branch small and tied to one step or one fix.
- Rebase or merge `main` before review only when needed.
- Run `npm run verify` and record the outcome.
- Review for the hard rules: local model only, no invented results or costs,
  no new secret in client code, and no agent tools in the MVP.

## 5. Documentation

Put requirement IDs, ADRs, the threat model, and engineering decisions under
`docs/`. Update `README.md` when a command or setup step changes.
