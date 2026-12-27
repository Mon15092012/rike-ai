# ADR-001 — Application shape and frontend/backend boundary

Status: Accepted for MVP planning
Date: 2026-12-27
Scope: Frontend, application backend, service boundaries

## Context

The repository is one Next.js 16 App Router application. It contains the web
UI, 10 route handlers, a proxy guard, Supabase auth helpers, admin APIs, and a
chat stream route. There is no separate backend service. The build produced 20
routes. The folder has no deployment files and no Git history.

The prompt asks for a modular architecture that separates frontend,
application backend, model gateway, inference runtime, memory, data, agent
services, and platform clients. It does not require a separate process for
each part on day one.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Modular monolith on Next.js (chosen) | Uses current code, auth cookies, proxy, and routes. One deploy for the MVP. Smallest change risk. | UI and API share one process and failure domain. Route handlers are tied to Next.js runtime rules. |
| B. Next.js frontend + Python FastAPI backend | Clear backend language for future AI work. Separate API process. | Must rebuild auth bridging, admin APIs, and SSE handling. Adds a second service to run and test now. |
| C. Separate Node API plus Next.js frontend | Backend can scale and deploy alone. | Splits working code and adds CORS, token, and deploy work before a measured need. |

## Decision

Use option A for the MVP. Keep a modular monolith with strict internal
boundaries:

- UI components call hooks and typed service interfaces only
  (`ChatService`, `StorageService`).
- Route handlers call domain modules only. Chat code stays behind
  `src/lib/ai/*`. Admin checks stay in `src/lib/admin/guard.ts`. Control
  mapping stays in `src/lib/control/*`.
- Server-only modules (`.env` secret access, admin client) must not be imported
  by client components.
- The backend never calls a hosted AI service. The model gateway boundary is
  defined in ADR-002.
- Split out a service only when a measured limit appears: independent scaling,
  a second runtime need, or a security boundary.

## Consequences

- The MVP stays small. Existing auth and admin behavior is kept.
- The Next.js server is a shared failure domain for UI and API. A server crash
  takes down both.
- Long chat streams run inside the same process as page requests. Add request
  limits and observe load before scaling out.
- Package or framework upgrades need care because the app uses Next.js 16
  features such as `proxy.ts` and route handlers.

## Failure domain

- Next.js process down: web UI and all APIs are unavailable.
- One route handler error: one request fails. It must not crash the process.
- Browser failure: one client session fails. Chat history stays in that
  browser unless it was saved.
- Supabase failure: auth and admin calls fail. Protected APIs return 401 or
  503; bootstrap returns a fallback payload.

## Migration path

1. Keep the boundaries above and add tests for route guards, prompt assembly,
   and streaming before any split.
2. Extract the model gateway first (ADR-002). It has the clearest contract and
   the highest chance of needing its own runtime.
3. Extract agent work later (ADR-005), because it needs isolation and
   permission controls.
4. Preserve the HTTP/SSE contract in `docs/API.md` (after it is corrected to
   match the code) so a later API service can replace route handlers without
   UI changes.
