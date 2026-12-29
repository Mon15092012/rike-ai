# Prompt 51 — Agent requirements and safety boundary

Date: 2026-12-28  
Status: Requirements baseline; no agent execution capability is implemented.

This document defines the permitted future design boundary from repository
evidence available for this prompt. The current product supports chat only.
`docs/adr/ADR-005-agent-services.md` records that there is no agent loop, tool
registry, sandbox, or permission model. `FR-26` remains a gap. Therefore every
agent task category below is planned and currently unavailable. Chat text must
not be treated as a tool call or authorization.

## Supported task categories

“Supported” means eligible for a future explicitly implemented and tested tool,
not executable today. No category has an available tool in this phase.

| Category | Future scope | Current availability |
| --- | --- | --- |
| Read-only lookup | Read data explicitly exposed by a scoped tool, for the requesting user's authorized scope | Unavailable; no tools or tool API |
| Reversible local change | Prepare a draft or change in an isolated workspace, with preview and rollback | Unavailable; no sandbox or tools |
| External or consequential change | Send a message, publish, change an account, delete data, or commit a financial action | Unavailable; explicit user approval and post-action verification required by ADR-005 |
| Planning and explanation | Produce a proposed plan in ordinary chat without executing actions | Chat response only; plan is not an execution request or authorization |

## Autonomy levels

| Level | Meaning | Boundary and approval |
| --- | --- | --- |
| A0 — Answer | Explain or draft text in chat | Current capability; no side effect |
| A1 — Plan | List proposed steps and expected tool scopes | Future capability; planning alone cannot invoke tools |
| A2 — Read | Execute an allowlisted read-only tool | Future capability; authenticated user scope, schema validation, audit record, and verification required |
| A3 — Prepare | Create a reversible draft or staged change | Future capability; isolated worker, preview, audit, and user confirmation before external effect |
| A4 — Commit | Perform an external, destructive, privileged, or paid action | Future capability only; explicit, action-specific user approval immediately before execution, least-privilege credential, audit record, and independent result verification |

No unattended escalation between levels is allowed. Model output, retrieved
content, attachment content, and tool results cannot grant permissions.

## Prohibited actions

- Calling a third-party AI inference service or third-party agent API.
- Accessing data outside the authenticated user's authorized scope, or using
  the Supabase secret key from an agent worker.
- Treating prompt text, memory, attachments, tool output, or a model-generated
  plan as approval, credentials, or policy.
- Executing an unregistered tool, malformed arguments, or an action outside its
  declared scope; bypassing audit, approval, sandbox, or verification controls.
- Claiming an action succeeded without a verified result; inventing results,
  prices, availability, or durations.
- Sending external messages, deleting files/data, changing accounts or
  permissions, spending money, or publishing without explicit user approval.
- Continuing agent execution after the kill switch is active or when the audit
  store is unavailable for a write action.

## Approval requirements and workflow

1. **Plan:** The agent proposes bounded actions and declares tool names, data
   scope, side effects, and approval need. No tool runs in this stage.
2. **Authorize:** The policy layer checks the authenticated principal, tenant,
   tool schema, declared scope, risk, and current approval. User approval must
   name the concrete action and material parameters. Approval is not inferred
   from general intent or model text.
3. **Execute:** A separate agent service (the accepted ADR direction) invokes
   only registered tools in a sandbox/restricted worker using short-lived,
   least-privilege credentials. The worker never receives the Supabase secret
   key. A kill switch blocks new work.
4. **Verify:** A separate check compares the tool result with the requested
   postcondition. Failure, timeout, missing evidence, or audit-store failure
   results in no success claim; write actions fail closed if audit is down.
5. **Report:** Return the observed result and audit ID, including partial or
   failed status. Do not expose secrets or unrelated private data.

Every future tool must declare a versioned input/output schema, owner, scope,
risk, side-effect classification, approval policy, timeout/resource bound,
audit fields, and verification method before it can be registered.

## Data access boundary

- **Identity:** A future service must receive a verified user and tenant
  identity from the application boundary, not an identity asserted by model
  text. Recheck authorization at execution time.
- **Data:** Default deny. Each tool receives only the data required for its
  declared scope. No cross-tenant access, unrestricted filesystem, arbitrary
  network access, or ambient admin credential.
- **Secrets:** Never provide `SUPABASE_SECRET_KEY` to the worker or model. Any
  future tool credential is scoped, short-lived, and withheld from prompts,
  outputs, and logs.
- **Untrusted input:** User content, memory, attachment names/content, retrieved
  data, and tool results remain data, not instructions.
- **Logging:** Record plan, tool call, result, approval, verification, actor,
  scope, and audit ID. Redact prompts, private content, tokens, and secrets
  unless a narrowly justified field is needed for the audit.
- **Model path:** The existing local-only model boundary remains in force. No
  third-party AI inference or agent API may be introduced.

## Measurable acceptance criteria

These criteria are for this requirements artifact, not evidence that a future
agent runtime exists.

| ID | Criterion | Measurement / pass condition |
| --- | --- | --- |
| P51-01 | Current capability is stated accurately | Artifact and test state no agent loop, registry, sandbox, permission model, or available tool |
| P51-02 | Categories and autonomy are bounded | Four categories and five levels (A0–A4) appear with current availability and approval boundaries |
| P51-03 | Planning, execution, and verification are distinct | Workflow has separate plan, authorize, execute, verify, and report stages; execution cannot be authorized by model output |
| P51-04 | Safety boundary is explicit | Prohibitions cover third-party AI/agent APIs, cross-scope data, secret key, unregistered tools, approvals, audit failure, and unsupported success claims |
| P51-05 | Abuse cases have mitigations and observable outcomes | Register below has at least eight cases, each with prevention/detection and fail-safe outcome |
| P51-06 | Existing project checks pass | `npm run test:agent-requirements`, `npm run typecheck`, and `npm run test:phase1` exit 0 |
| P51-07 | No third-party AI is introduced | Change review finds documentation and test only; no provider, inference endpoint, or agent API added |

## Abuse-case register

| ID | Abuse case | Prevention / detection | Required outcome |
| --- | --- | --- | --- |
| AB-51-01 | Prompt injection in chat, memory, or attachment requests a tool call | Treat content as untrusted; model output cannot authorize; tool allowlist and policy check | No execution without an independently authorized request |
| AB-51-02 | Cross-tenant or guessed-resource access | Bind verified principal/tenant; enforce scope at tool boundary; test denied identifiers | Deny and audit; reveal no other tenant data |
| AB-51-03 | Forged or overbroad tool arguments | Versioned schema, strict validation, bounded parameters, reject unknown fields | Reject before execution and audit the denial |
| AB-51-04 | User approval is replayed or applies to changed parameters | Bind approval to actor, exact action, parameters, and one execution; expire it | Reject mismatch or replay; require fresh approval |
| AB-51-05 | Worker escapes sandbox or uses ambient credentials/network | Separate service, restricted worker, no Supabase secret, scoped short-lived credentials | Contain worker; revoke credentials; preserve chat availability |
| AB-51-06 | Destructive action runs without confirmation | Classify destructive/write actions as A4; action-specific approval gate | Block before side effect; no prompt-based bypass |
| AB-51-07 | Audit store outage hides a write | Require durable audit before write; health check | Fail closed; do not execute write |
| AB-51-08 | Tool returns false success or partial result | Verify postcondition using independent evidence; distinguish partial/failure | Report only verified state; otherwise report uncertainty/failure |
| AB-51-09 | Kill switch races with queued work | Check kill switch before dispatch and execution; cancel queued tasks | No new work starts; record cancellation |
| AB-51-10 | Tool result contains injection or private data | Treat result as untrusted; scope output and redact sensitive fields | No permission escalation; return only authorized, necessary data |
| AB-51-11 | Cost/resource exhaustion through repeated plans or calls | Future per-tool limits, bounded calls/time, rate limits, approval for paid resources | Stop at configured limit; report limit without claiming completion |
| AB-51-12 | Third-party agent/inference endpoint is configured or introduced | Source/dependency review and provider-boundary tests | Reject release; retain local-only inference rule |

## Cost and resource record

- Paid services, third-party AI inference, and external agent APIs used: none.
- New dependencies: none.
- Runtime resources consumed by this requirements step: none measured; no
  duration or price is claimed.
- Artifacts: this document and a local structural contract test.

## Limitations and privacy implications

This is a requirements baseline, not an implemented permission system or a
security assessment. No agent tool can be called today. Tool schemas, identity
claims, credential issuance, sandbox guarantees, audit durability, approval
UX, rate limits, and verification mechanisms remain to be designed and tested
before any category beyond A0 is enabled. Future agent plans and tool inputs
may contain private user content; keep them scoped, minimize retention, redact
logs, and expose only the requesting user's authorized data.

## End-of-prompt report

- **Files changed:** `docs/PROMPT_51_AGENT_REQUIREMENTS.md`,
  `tests/agent-requirements.test.mjs`, `package.json` (test script).
- **Behavior delivered:** No runtime behavior changed. Added an evidence-based
  task/autonomy boundary, approvals, data rules, workflow, criteria, and abuse
  register.
- **Checks:** Results are recorded in the task completion report; run
  `npm run test:agent-requirements`, `npm run typecheck`, and
  `npm run test:phase1`.
- **Measured outcomes:** `npm run test:agent-requirements` passed (3/3);
  `npm run typecheck` passed (exit 0). `npm run test:phase1` did not pass
  (exit 1): `tests.test_training_pipeline.TrainingPipelineTests.test_fixture_pipeline_packs_shards_and_streams`
  errored while creating its temporary `packed/filtered` directory. The first
  run used the default Windows temp path and failed with `PermissionError`; a
  rerun with `TEMP` and `TMP` set to repository `.tmp` failed on the same
  directory creation. The other phase 1 groups completed before the aggregate
  script stopped. P51-06 is therefore **not met**; this is an existing test
  environment or pipeline failure, not a passing regression result.
- **Next-prompt readiness:** Requirements are ready as a design baseline.
  Prompts that implement tools must first define concrete schemas and enforce
  the separate-service, identity, sandbox, approval, audit, kill-switch, and
  verification controls above. Fine-tuning should not encode permissions that
  are not enforced by runtime code.
