# Streaming response transport

## Design

`POST /api/chat/stream` carries UTF-8 Server-Sent Events over a same-origin
authenticated `fetch` request. The route verifies the Supabase session before
opening a stream and calls only the configured local Ollama endpoint. Event
frames have `start`, `delta`, and one terminal `done` or `error` event. Each
stream has a server-generated assistant message ID.

The response source produces at most one event per `ReadableStream.pull()`,
which leaves the stream queue bounded by its high-water mark and lets the
consumer's read pace apply backpressure. Stop or client disconnect aborts the
upstream request and cancels the Ollama response reader. The model request has
a 90 second timeout; the client has a 125 second total request deadline.
Streaming telemetry is finalized on completion, error, or cancellation.

## Partial output and recovery

The UI applies each delta to one locally generated assistant message ID. A
normal completion requires the `done` frame. If the transport closes first,
the UI marks that message as an error and retains the partial text. Stop keeps
the partial text with stopped status. The client does not automatically retry
or resume a POST. A user retry creates a fresh assistant message ID, so bytes
from a new generation cannot duplicate onto an earlier partial message.
Resume cursors and replayable server event storage are not implemented.

## Verification criteria

- Split SSE frame boundaries must parse into the original ordered deltas.
- One completed stream invokes `onDone` once and performs one request.
- EOF before `done` preserves deltas and invokes `onError`.
- Stop cancels the response reader and invokes neither completion nor error.
- Route checks require pull-driven output, upstream timeout, and cancellation.

Run `npm.cmd run test:streaming-transport` for these checks, then run
`npm.cmd run typecheck` and `npm.cmd run lint`. Existing regression commands
are recorded in `docs/RELEASE_PIPELINE.md`.

## Limits, privacy, and cost

Prompt content and generated text pass through the authenticated app server to
the local Ollama service. This change adds no hosted AI provider, API key, or
new package. It does not persist in-progress deltas; durable conversation
storage receives the user turn before generation and the assistant snapshot
after the stream callback. In-memory server events are not replayable after a
disconnect. No price, duration estimate, or resource measurement is asserted;
runtime use depends on local model size, host capacity, and request content.
