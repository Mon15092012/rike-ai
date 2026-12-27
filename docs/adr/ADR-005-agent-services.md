# ADR-005 — Agent services

Status: Accepted direction
Date: 2026-12-27
Scope: Agent orchestration, tools, permissions

## Context

The RIKE-AI master plan includes an autonomous agent phase (Phase 3, prompts
51–75). The current repository has no agent loop, no tool registry, no
sandbox, and no permission model. Chat only builds a prompt and streams a
model reply. The MVP excludes agent tools.

The long-term vision needs planning, tool execution, and verification. It
also needs a hard boundary so model text cannot trigger unsafe actions.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Tools inside Next.js route handlers | Small start. Shares the current server. | The server has the Supabase secret key. Model-triggered actions near admin data are too risky. Hard to sandbox. |
| B. Separate agent service (chosen direction) | Isolated runtime, scoped tools, clear audit and kill switch. Can be limited to worker processes. | More services and protocol work. Must wait for Phase 3 and model gateway stability. |
| C. Third-party agent API | Less code to write. | Forbidden by the product hard rule. Rejected. |

## Decision

Do not build agent features in the MVP. If Phase 3 starts, build a separate
agent service with these rules:

1. The agent service never receives the Supabase secret key.
2. It calls the model gateway through a versioned internal API.
3. Every tool has a schema, scope, risk level, and owner.
4. Tools run in a sandbox or a restricted worker. They get short-lived,
   least-privilege credentials only when needed.
5. Write actions, payments, account changes, file deletes, and external
   messages need explicit user approval.
6. Every plan, tool call, result, and approval is logged with an audit ID.
7. A verification step checks the result before the agent reports success.
8. A kill switch stops the agent service without stopping basic chat.

## Consequences

- The MVP stays a chat product. No prompt can cause a side effect.
- Future agent work has a clear security boundary from the start.
- The agent service is a separate failure domain. Its outage must not break
  basic chat.
- The API and data model for tools do not exist yet. Phase 3 defines them.

## Failure domain

- Agent service down: chat still works. Agent tasks fail with a clear error.
- Unsafe tool call: blocked by permissions, approval, or sandbox before
  execution.
- Bad model plan: verification step rejects the result; no silent success.
- Audit store down: agent write actions fail closed.
- Credential leak: scoped, short-lived credentials limit impact; rotate them.

## Migration path

1. Finish Phase 1 and the MVP baseline tests.
2. Define agent requirements, prohibited actions, approval rules, and abuse
   cases (Phase 3 prompt 51).
3. Put the model gateway behind a stable API.
4. Add read-only tools first, with audit and a kill switch.
5. Add write tools only with approval and verification.
6. Do not let agent tools call third-party AI services.

## Related requirements

`FR-26`, hard constraint 1, hard constraint 6.
