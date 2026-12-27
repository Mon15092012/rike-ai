# ADR-002 — Model gateway and inference runtime

Status: Accepted for MVP planning
Date: 2026-12-27
Scope: Model gateway, inference runtime, prompt policy, streaming

## Context

Today the chat route handler does all model work:

- It checks auth and maintenance mode.
- It validates the request.
- It calls `resolveProvider()` and `resolveChatModel()` in
  `src/lib/ai/provider.ts`.
- It builds messages with `assembleContext()` in `src/lib/ai/assemble.ts`.
- It calls local Ollama at `http://127.0.0.1:11434/api/chat` and emits SSE
  events `start`, `delta`, `done`, and `error`.

`resolveProvider()` is hard-coded to Ollama. The installed model is
`qwen2.5:1.5b` (986,061,892 bytes, measured in the audit). Dormant OpenAI,
Groq, OpenRouter, and Gemini model maps and an OpenAI-compatible stream
function still exist in the code. They must not be enabled.

The planned fine-tune base is `Qwen2.5-7B-Instruct` (Apache-2.0). This PC has no
NVIDIA GPU, so local serving uses the smaller model for now. No latency,
throughput, or concurrency measurement exists.

## Options

| Option | Pros | Cons |
| --- | --- | --- |
| A. In-process gateway module + Ollama (chosen for MVP) | Current code. Loopback only. Easy model management with Ollama. No new service. | Gateway shares the Next.js process. Ollama has no auth and no measured concurrency. CPU speed is unknown. |
| B. Standalone gateway service + Ollama | Clear network boundary. Can serve web and native clients. | More deployment, auth, and monitoring work now. Not needed for one client. |
| C. Standalone gateway + vLLM on GPU | Better fit for concurrent GPU serving and future fine-tuned model. | Needs a GPU host and operations. This PC has no NVIDIA GPU. No cost or availability is approved. |
| D. Hosted AI API (OpenAI, Gemini, Groq, etc.) | No local runtime work. | Forbidden by the product hard rule. Rejected. |

No performance claim is made for any option. Option C is a future candidate,
not a current choice.

## Decision

Use option A for the MVP:

1. Treat the model gateway as one logical boundary. It owns prompt assembly,
   language and style rules, model selection policy, request limits, and
   streaming adaptation.
2. Keep the gateway module in-process until a second client or a second
   runtime needs it. The application backend must be the only caller of the
   inference runtime.
3. Keep Ollama on loopback (`127.0.0.1:11434`) now. Do not expose it to a
   network. Do not add a hosted fallback. If the local model is down, the
   request fails with 503 or a retryable stream error.
4. Keep `resolveProvider()` local-only. Remove or isolate dormant hosted
   provider branches in a later code step, with a test that asserts local-only
   serving.
5. Re-evaluate the runtime only after the approved fine-tuned model exists and
   a fixed probe set gives latency and quality numbers. vLLM is the first
   candidate for GPU serving. llama.cpp server is a fallback candidate for
   small hosts.

## Consequences

- Model policy is in one place. UI code never calls a model directly.
- One process failure can stop both chat and the web UI.
- Ollama has no authentication. Any local process on the host can call it
  unless the host firewall or binding blocks it.
- The gateway must not return a hosted reply when Ollama fails. The system
  fails closed.
- Dormant third-party provider code remains a risk until removed or guarded.

## Failure domain

- Ollama down or model missing: `/api/chat/stream` returns 503. The UI shows
  an error and Retry. Other web pages can still work.
- Gateway code error or stream failure: the stream sends an `error` event with
  `retryable: true`. Full reply text is not persisted.
- Local port exposed: other local users or processes can call the model.
- Provider misconfiguration: no hosted fallback exists. The request fails.
- Bad model output: prompt rules cannot guarantee safety or accuracy. Quality
  and safety remain open until measured.

## Migration path

1. Keep the existing SSE events and `ChatInput` shape.
2. Move prompt, model resolution, limits, and provider calls behind a small
   gateway interface. Route handlers call that interface only.
3. Add a health check and a model inventory check. Record the model name and
   date in test evidence.
4. When a GPU runtime is approved, run the fine-tuned model behind a gateway
   service. Use a fixed probe set to compare it with the current model.
5. Cut over behind a flag. Keep the old model route for rollback. Change the
   model only through the approved training and release gates.

## Update — Steps 06 and 07 (2026-12-27)

- Dormant hosted provider maps and the OpenAI-compatible stream function were
  removed from `src/lib/ai/provider.ts` in Step 06. `resolveProvider()` is
  Ollama only, and the model URL must be loopback.
- Step 07 added the provider-neutral `ModelAdapter` interface
  (`src/lib/ai/adapter.ts`) and the only implementation, the loopback-only
  local Ollama adapter (`src/lib/ai/adapters/ollama.ts`). `gateway.ts` is now a
  compatibility facade over `ModelAdapter`. See `docs/MODEL_ADAPTER.md`.
- The consequence "Dormant third-party provider code remains a risk until
  removed or guarded" is closed for the current code. Model digest pinning
  (SEC-07) remains open.

## Related requirements

`FR-03`, `FR-16`, `FR-17`, `FR-19`, `NFR-01`, `NFR-06`, `NFR-07`.
