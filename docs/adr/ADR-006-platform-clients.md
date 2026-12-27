# ADR-006 — Platform clients

Status: Accepted direction
Date: 2026-12-27
Scope: Web, Windows, Android, iOS clients

## Context

The current client is a responsive Next.js web app. It has light, dark, and
system themes, a desktop sidebar, and a mobile drawer. The master plan lists
Web, Windows, Android, and iOS as the long-term platforms. No native client
code, app packaging, or store configuration exists in the repository.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Web only for MVP; native clients later (chosen) | Keeps MVP scope small. One UI to test. No app store or signing work now. | No offline app or native integrations in the MVP. |
| B. Cross-platform framework now (for example React Native or Flutter) | Shared UI code across mobile platforms. | A second UI stack before the API and model are stable. Adds build and test work now. |
| C. Native Windows, Android, and iOS apps now | Best platform fit and native features. | Three codebases. Too large for the MVP. |
| D. Wrap the web app in a desktop/mobile shell | Fast reuse of the web UI. | Often still needs platform auth, storage, and speech work. Security and store review remain. |

## Decision

Use option A for the MVP:

- The MVP client is the responsive web app only.
- Keep platform-neutral contracts in the application backend. Use JSON and
  SSE events that do not depend on Next.js internals.
- Keep model prompts, provider calls, admin checks, and secrets on the server.
  A future client must not embed the model, a hosted AI key, or the Supabase
  secret key.
- Do not choose a cross-platform framework in this step. Decide it in Phase 4
  after the final model, gateway API, and auth flow are approved.
- Native clients must use the same server-side rules. No client gets a
  privileged bypass.

## Consequences

- The MVP has no Windows, Android, or iOS package.
- Web auth uses cookies. Native clients will need an approved token or
  callback flow. That design is open.
- Browser voice stays dependent on the browser speech service. Native voice
  would need a separate design later.
- Keeping HTTP/SSE contracts stable lowers the cost of adding clients later.

## Failure domain

- One client bug affects only that client. It must not change server data
  without the same validation as the web client.
- A stale native client can send old request shapes later. Version the API
  and reject bad input.
- A client-side secret would expose all users. Never put a server secret in a
  client.
- Web-only speech may fail in some browsers. The composer must still accept
  typed text.

## Migration path

1. Stabilize the chat stream and storage/auth contracts.
2. Version the HTTP/SSE API and document it.
3. Approve a native auth flow with short-lived tokens and secure storage.
4. Build one platform first (for example Windows or Android). Validate it
   against the web client.
5. Add the remaining platforms after the first one passes the same tests.
6. Keep the web client as the reference implementation.

## Related requirements

`FR-25`, `NFR-09`, `NFR-10`, `NFR-11`.
