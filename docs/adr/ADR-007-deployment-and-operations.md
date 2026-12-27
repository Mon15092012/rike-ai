# ADR-007 — Deployment and operations

Status: Accepted direction
Date: 2026-12-27
Scope: Deployment topology, runtime placement, operations

## Context

This repository has no Dockerfile, no CI workflow, no `vercel.json`, and no
deploy script. Local development runs Next.js on the user's Windows PC and
Ollama on loopback `127.0.0.1:11434`. Supabase is a linked managed project.
The folder is not a Git repository. There is no measured host cost,
availability, or uptime.

The MVP must serve chat from a self-hosted open-weight model. A hosted web
platform that cannot reach the local model cannot serve chat without a reachable
gateway or tunnel.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. Local PC only | No hosting cost. Matches current dev. | Not a public release. Sleep, reboots, and local access limit availability. |
| B. Single application host: Next.js server + loopback model + managed Supabase (chosen direction for MVP) | One host boundary. App server can reach the model directly on loopback. Fewer moving parts. | Host outage takes down UI and API. Needs backups, process management, firewall, and monitoring. |
| C. Hosted frontend plus self-hosted model gateway | Frontend scales on a managed platform. | Must expose a secure gateway to the model. Adds auth and network work. Not needed for the MVP. |
| D. Split containers for web, gateway, and inference | Independent scaling and deployment. | More operations before load exists. Use later. |

No host is selected in this step. No price or availability is claimed.

## Decision

Use option B as the MVP target direction, and defer host selection:

1. One host runs the Next.js application and can reach the local inference
   runtime over loopback or a private network. Do not expose Ollama to the
   public internet.
2. Supabase remains the managed identity and admin data service. Keep the
   secret key on the server.
3. Do not deploy the Next.js app to a platform that cannot reach the model
   unless a secure gateway exists.
4. Add before public release: Git history, CI checks, process supervision,
   health checks, backups, logs without secrets or private prompts, a firewall,
   and request limits.
5. Select the host only after the MVP gates pass. Record any cost and get
   user approval before spending money.

## Consequences

- One host is a single failure domain for the web app and chat API.
- Local development and production can use the same topology, which lowers
  migration risk.
- Public release waits for operational basics that do not exist yet.
- A later split needs a stable gateway contract and auth between services.

## Failure domain

- Host down: web UI and chat are unavailable. Supabase data remains.
- Host disk full: model load, logs, or builds fail. Add disk checks and log
  rotation.
- Host memory or CPU exhausted: model replies slow or fail. Add limits and
  monitoring; do not claim performance before measuring.
- Model port exposed: local or network users can call the model. Keep loopback
  binding and firewall rules.
- Secret key exposed: full Admin API access. Rotate the key and audit access.
- Supabase outage: auth/admin fails. Serve a clear error; no secret fallback.
- No backup: data loss on host failure. Back up app config and admin schema
  notes; user chat data stays local in the MVP.

## Migration path

1. Create Git and CI. Add typecheck, lint, build, and tests as gates.
2. Fix lint and the workspace-root warning before release.
3. Pick a host that meets the loopback/private network rule. Record cost and
   approval.
4. Add the model gateway as a separate process when the host or client count
   needs it.
5. Move inference to a GPU host only after the final fine-tuned model is
   approved and measured.
6. Add a container or service layout only with a measured scaling need.

## Related requirements

`NFR-01`, `NFR-02`, `NFR-03`, `NFR-07`, `NFR-12`, `NFR-14`, `NFR-16`,
`NFR-17`, `AC-15`, `AC-17`.
