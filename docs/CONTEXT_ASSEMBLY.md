# RIKE-AI — Context window and conversation assembly

Date: 2026-12-28
Step: 16 (Context window and conversation assembly)
Status: Implementation and recorded tests complete.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`, `docs/TOKENIZATION.md`,
`src/lib/ai/prompt.ts`, `src/app/api/chat/stream/route.ts`, local Ollama
metadata, and `C:\Users\monem\AppData\Local\Ollama\server.log`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Count tokens with the Qwen2.5 tokenizer, not with character length.
- Keep chat on local Ollama.
- Assembly is request-scoped. One user's turns must not enter another user's
  assembled prompt.

## 1. Measured context facts

These values were measured on 2026-12-28 before the assembler was written.

| Fact | Measured value | Method |
| --- | --- | --- |
| Live model | `qwen2.5:1.5b` | `GET http://127.0.0.1:11434/api/tags` and `ollama show` |
| Model context length | 32768 | `ollama show qwen2.5:1.5b` field `context length` |
| Ollama version | 0.40.26 | `ollama --version` |
| `OLLAMA_CONTEXT_LENGTH` | `0` | Ollama server log `server config` |
| Reported VRAM for default context | `0 B` | server log `vram-based default context` |
| Default `num_ctx` | 4096 | same server log line |
| Loaded-model `CONTEXT` | 4096 | `ollama ps` after one local `/api/chat` call |
| Loaded processor | `100% CPU` | same `ollama ps` output |
| GPU used by Ollama | none; Intel UHD 630 dropped | server log `dropping integrated GPU` |
| Host GPU probe | Intel UHD Graphics 630, AdapterRAM 1073741824 | `Win32_VideoController` |
| `nvidia-smi` | failed | command output: not running as administrator or no TCC device |

The serving window used by this step is **4096**, because that is the measured
loaded-model `CONTEXT`. The model maximum 32768 is recorded and is not used as
the live budget.

Vendored tokenizer files used for counting:

| File | Bytes | SHA-256 |
| --- | --- | --- |
| `training/tokenizer/vendor/qwen2.5/tokenizer.json` | 7031645 | `c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539` |
| `training/tokenizer/vendor/qwen2.5/tokenizer_config.json` | 7305 | `5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583` |

`node .tmp/compare_js_tokenizer.mjs` compared `@huggingface/tokenizers` 0.3.0
against the Prompt 15 Python result file: 48 fixtures, mismatch 0.

## 2. Assembly policy

These rules are the contract for the implementation.

1. Output is a deterministic list of `{role, content}` messages.
2. The first message is always the RIKE-AI system instructions, including
   language, style, and this request's memory notes.
3. An optional conversation summary, if present and non-empty, is the second
   message, as a system message labelled `Conversation summary:`.
4. History is sanitized. Non-object turns, unknown roles, and empty turns with
   no attachment reference are dropped. The assembler does not throw on
   malformed turns.
5. User attachment references include file name, kind, and byte size. File
   bytes, data URLs, and preview URLs are never copied into the prompt.
6. Token counts use `training/tokenizer/vendor/qwen2.5/tokenizer.json`.
7. Serving window: 4096 tokens, matching the measured Ollama `CONTEXT`.
8. Output reserve: 512 tokens. This is a policy constant, not a measured reply
   length. Input budget = 4096 - 512 = 3584 prompt tokens.
9. The chat route sends `options.num_ctx = 4096` so the runtime window matches
   the assembler.
10. If the assembled prompt exceeds the input budget, drop the oldest history
    turns first. Keep the latest user turn. Keep system instructions.
11. If turns were dropped and no summary was supplied, insert a system note
    with the omitted turn count only. Do not copy omitted turn text into that
    note.
12. If the latest user turn still does not fit, keep a suffix of that turn that
    fits and mark the assembly as truncated.
13. The same sanitized input must produce the same messages and the same token
    counts.
14. Assembly uses only the current request's `userId`, `conversationId`,
    history, memory, and summary. It must not read a process-wide history
    cache.
15. If a request history turn carries `ownerUserId` or `conversationId` that
    does not match the current request, drop that turn.
16. The budget unit is the local Qwen chat-template token count, including the
    generation prompt. Consecutive system messages are counted as one merged
    system block joined by a blank line, because that form matched measured
    Ollama 0.40.26 `prompt_eval_count` values.

Summary generation is out of scope. Prompt 19 owns that. This step only
assembles a summary when one is supplied.

The first implementation counted message content tokens only. Measurement
showed that unit can overflow the 4096 serving window. The budget unit was
then changed to prompt tokens. Section 5 records both measurements.

## 3. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P16-01 | Assembly is deterministic. | Assemble the same input twice. | Messages and token counts are identical. |
| P16-02 | System instructions are present. | Inspect assembled messages. | First message role is `system` and contains the RIKE-AI identity line. |
| P16-03 | Recent messages are preferred. | Long conversation over a small test budget. | Oldest turns are dropped first. Remaining history stays oldest-first. Latest user turn remains. |
| P16-04 | Summaries are assembled when supplied. | Input with `summary`. | A system message contains that summary text. |
| P16-05 | Attachment references are metadata only. | User turn with attachment metadata and a fake data URL field. | Prompt contains name, kind, and size. Prompt does not contain the data URL or file bytes. |
| P16-06 | Token budget is enforced with the Qwen tokenizer. | Count assembled tokens with the Qwen tokenizer. | Count is `<=` the input budget used by that test. Character length is not the budget unit. |
| P16-07 | Boundary cases hold. | Budget equal to the assembled size, then one token smaller. | Equal budget keeps the messages. Smaller budget drops or truncates and still stays within budget. |
| P16-08 | Malformed history does not crash. | Null turns, bad roles, non-string content. | Assembler returns a valid message list or a controlled empty-history result. No throw. |
| P16-09 | Cross-user and cross-conversation turns are excluded. | Mix foreign `ownerUserId` and `conversationId` into history. | Foreign turn text is absent from the assembled prompt. A second user's assembly does not contain the first user's unique marker. |
| P16-10 | Live route uses the assembler and local Ollama only. | Source review of the chat route and provider. | Route calls the assembler. `resolveProvider()` still returns Ollama. No hosted AI key is added. |
| P16-11 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P16-12 | No invented numbers. | Compare published counts with measurement output. | Every published size, token count, and context value comes from a command or result file from this step. |

P16-06 originally named content tokens as the counted unit. After the overflow
measurement in section 5, the enforced unit is prompt tokens. Character length
is still not the budget unit.

## 4. Out of scope

- Summary generation
- Short-term memory store (Prompt 17)
- Persistent memory product changes (Prompt 18)
- Raising Ollama `num_ctx` to the model maximum 32768
- Reply-quality scoring
- Hosted tokenizer or inference APIs

## 5. Measurement results

### 5.1 Default Hello assembly

Measured with `node --experimental-strip-types --import ./tests/register-ts-resolve.mjs .tmp/measure_prompt16_final.mjs`.

| Item | Value |
| --- | --- |
| System content tokens | 198 |
| Assembled content tokens | 199 |
| Assembled prompt tokens | 212 |
| Message count | 2 |
| Ollama `prompt_eval_count` | 212 |
| Remaining window after that prompt | 3884 |
| Input budget | 3584 |

Local prompt-token count matched Ollama for this two-message prompt.

### 5.2 Content-token budget overflow

These measurements used the first assembler, which budgeted content tokens.

| Probe | Content tokens | Ollama tokens | Notes |
| --- | --- | --- | --- |
| Hello, `num_ctx` 4096 | 199 | `prompt_eval_count` 212 | Template overhead 13 |
| Near-budget one user turn, content 3584 | 3584 | `prompt_eval_count` 3597 | Remaining window 499, below the 512 reserve |
| 19-message summary conversation | 237 | `prompt_eval_count` 330 | Local unmerged template count was 335 |
| Packed short turns, content 3577, `num_ctx` 4096 | 3577 | `prompt_eval_count` 4091 | Server log `task.n_tokens = 4091` |
| Same packed prompt, `num_ctx` 32768 | 3577 | server log `n_tokens = 7950` | Local unmerged template count was also 7950 |

The packed `num_ctx` 4096 call returned HTTP 200 and `prompt_eval_count` 4091.
The later `num_ctx` 32768 call showed the true prompt size was 7950. A
content-token budget of 3584 therefore did not keep the packed prompt inside
the 4096 serving window.

Ollama 0.40.26 merged consecutive system messages with a blank line before
template tokenization:

| Probe | Unmerged local count | Merged local count | Ollama `prompt_eval_count` |
| --- | --- | --- | --- |
| Summary conversation, 19 messages | 335 | 330 | 330 |
| Omitted-turn note, 4 messages | 292 | 287 | 287 |

### 5.3 Final prompt-token budget

Measured after the assembler switched to prompt tokens.

| Probe | Result |
| --- | --- |
| Hello prompt tokens | 212, equal to Ollama `prompt_eval_count` 212 |
| Long 30-pair conversation on the default budget | 3285 prompt tokens, 2972 content tokens, 62 messages, `droppedTurns` 0 |
| Same long conversation on budget 280 | 234 prompt tokens, `droppedTurns` 60, last content `LATEST_USER_TURN` |
| Boundary conversation | full 242 prompt tokens; one token smaller produced 237 prompt tokens and dropped 2 turns |
| 900 packed short turns | 3580 prompt tokens, 1707 content tokens, 375 messages, `droppedTurns` 528, latest role `user` |
| Same packed assembly sent to Ollama | `prompt_eval_count` 3580, remaining window 516 |
| Loaded model after the final probes | `ollama ps`: `qwen2.5:1.5b`, `CONTEXT` 4096, `100% CPU` |

3580 is `<=` 3584. Remaining window 516 is `>=` the 512 output reserve.

### 5.4 Acceptance outcomes

| ID | Result | Evidence |
| --- | --- | --- |
| P16-01 | Pass | `assembly is deterministic` |
| P16-02 | Pass | `system instructions stay first` |
| P16-03 | Pass | `long conversations drop oldest turns first`; measured `droppedTurns` 60 on budget 280 |
| P16-04 | Pass | `supplied summary is assembled as a system message` |
| P16-05 | Pass | `attachment references keep metadata and drop bytes` |
| P16-06 | Pass | Assembled `inputTokens` equals local prompt-token count and stays `<=` budget. Packed 900-turn case measured 3580. |
| P16-07 | Pass | `token budget boundary keeps equal size and shrinks when one token smaller`; measured 242 then 237 |
| P16-08 | Pass | `malformed history does not throw` |
| P16-09 | Pass | `foreign user and conversation turns are excluded` |
| P16-10 | Pass | Route source calls `assembleContext(` and sends `num_ctx: CONTEXT_WINDOW_TOKENS`. `resolveProvider()` returns `kind: "ollama"`. |
| P16-11 | Pass | Section 8 commands exited 0. |
| P16-12 | Pass | Published counts come from the measurement scripts, test output, `ollama ps`, or the Ollama server log. |

## 6. Files for this step

- Added `docs/CONTEXT_ASSEMBLY.md`
- Added `src/lib/ai/tokenizer.ts`
- Added `src/lib/ai/assemble.ts`
- Added `tests/context-assembly.test.mjs`
- Added `tests/ts-resolve.mjs`
- Added `tests/register-ts-resolve.mjs`
- Updated `src/lib/ai/prompt.ts`
- Updated `src/lib/services/chat.ts`
- Updated `src/app/api/chat/stream/route.ts`
- Updated `docs/API.md`
- Updated `docs/adr/ADR-002-model-gateway-and-runtime.md`
- Updated `package.json` and `package-lock.json`
- Updated `.github/workflows/ci.yml`

## 7. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama `/api/chat` probes in this step: used only on
  `http://127.0.0.1:11434`. No hosted model was called.
- New npm package: `@huggingface/tokenizers` 0.3.0, Apache-2.0.
- Installed package tree size: 466763 bytes under
  `node_modules/@huggingface/tokenizers`.
- Tokenizer files were already vendored by Prompt 15. This step did not
  download them again.
- Wall-clock duration of the whole step was not measured. No duration is
  claimed for the step as a whole.
- `npm run build` reported `Compiled successfully in 38.5s` and generated 20
  routes.

## 8. Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Context assembly tests | `npm run test:context` | Exit 0. 11 tests passed. Duration 7101.2223 ms on the recorded regression run. |
| Auth regression | `npm run test:auth` | Exit 0. 5 tests passed. |
| Tokenizer regression | `npm run test:tokenizer` | Exit 0. 6 tests, OK. |
| Conversation contract | `npm run test:conversation-contract` | Exit 0. 6 tests passed. |
| Chat shell contract | `npm run test:chat-shell` | Exit 0. 4 tests passed. |
| Schema contract | `npm run check:schema` | Exit 0. `Schema contract passed: 10 tables have RLS; tenant keys and metadata-only storage checks present.` |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 38.5s. 20 routes generated. |
| JS vs Python tokenizer | `node .tmp/compare_js_tokenizer.mjs` | 48 fixtures, mismatch 0. |
| Final assembly measurement | `node --experimental-strip-types --import ./tests/register-ts-resolve.mjs .tmp/measure_prompt16_final.mjs` | Exit 0. Values in section 5.3. |

Node warned that `package.json` has no `"type": "module"`. The tests still
passed.

An earlier `npm run format:check` in this continuation reported style issues
in `src/lib/api/v1/validation.ts` and `tests/conversation-contract.test.mjs`.
This step did not edit those files. The later `npm run format:check` used for
P16-11 exited 0.

## 9. Known limitations

- Chat history still comes from the browser request. The current UI does not
  send `ownerUserId` on turns. Untagged turns are kept for the signed-in
  request. Server-side conversation storage is not in this step.
- Browser `localStorage` keys are `rike.v1.*` and are not partitioned by user
  id. Two accounts on the same browser profile can still see the same local
  history. Assembly cannot repair that storage model.
- The current UI does not send `summary`. Prompt 19 owns summary generation.
- The 512-token output reserve is a policy constant. Reply length was not
  measured.
- Prompt-token counting matches the measured Ollama 0.40.26 merge of
  consecutive system messages. A later Ollama or template change needs a new
  measurement.
- If system instructions plus memory notes alone exceed the budget, the
  assembler can still return a prompt over budget. Memory-note size is not
  capped in this step.
- Packed-turn dropping currently removes one oldest turn per loop. The packed
  900-turn unit test took 6434.7583 ms on the recorded regression run.
- A signed-in browser chat through `/api/chat/stream` was not exercised in
  this step. Route behavior was checked by source review, unit tests, and
  direct local Ollama probes of assembled messages.
- Dormant OpenAI-compatible stream code remains in the chat route.
  `resolveProvider()` still returns local Ollama.
- The repository is still not a Git repository, so this step cannot show a
  Git diff.
- CI now runs `npm run test:context`. That workflow was not executed on
  GitHub in this step.

## 10. Security and privacy implications

- Assembly is request-scoped. It does not keep a process-wide conversation
  cache.
- Turns tagged with a foreign `ownerUserId` or `conversationId` are dropped.
- Attachment bytes, data URLs, and preview URLs are not copied into the
  prompt. Only name, kind, and byte size are included.
- Token counting loads vendored local files. The runtime path does not fetch
  Hugging Face.
- Chat remains on local Ollama. No hosted AI key was added.
- History text still arrives from the client. A signed-in user can submit
  another conversation's untagged text in the request body. Full ownership
  checks need server-side conversations.
- Omitted-turn notes contain a count only. They do not copy dropped private
  text into a new system message.
- Direct Ollama probes used fixture strings, not user chats.
- Future logs must not store full private prompts.

## 11. Next-prompt readiness

Prompt 17 is short-term memory. It can use this assembler as the only path
that turns history into model messages.

Prompt 17 should keep request-scoped assembly, the 4096 serving window, and
prompt-token budgeting. It should not reintroduce a process-wide history
cache.

## 12. End-of-prompt report

### Files changed

See section 6.

### Behavior delivered

- Deterministic request-scoped context assembly with system instructions,
  recent messages, optional summaries, attachment metadata, and prompt-token
  budgeting against the measured 4096 window.
- Oldest-turn truncation, omitted-turn counts, and latest-user suffix
  truncation.
- Foreign tagged turns dropped.
- Chat route sends assembled messages to local Ollama with `num_ctx` 4096.

### Tests

See section 8. Context tests, listed regressions, format, lint, typecheck, and
production build passed.

### Known limitations

See section 9.

### Security and privacy

See section 10.

### Cost

See section 7. Paid cost: 0.

### Next prompt

Prompt 17: short-term memory.
