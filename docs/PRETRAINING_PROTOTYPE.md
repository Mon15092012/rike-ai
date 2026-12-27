# RIKE-AI — Pretraining prototype

Date: 2026-12-28
Step: 35 (Pretraining prototype)
Status: Measurement and recorded tests complete. This run is a prototype.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/TRAINING_DATA_PIPELINE.md`, `docs/MODEL.md`,
`docs/adr/ADR-008-tokenizer.md`, `data/dataset_pipeline_manifest.json`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Label every artifact as a prototype. Do not claim production intelligence.
- Do not train on the test split.
- Do not download or fine-tune Qwen weights in this step.
- Do not swap the live chat model or tokenizer.
- Prompt 29, Prompt 31, and Prompt 33 were not started.

## 1. Current training facts

These facts were read from the local machine before this step trained.

| Fact | Current value | Source |
| --- | --- | --- |
| Python | 3.14.8 | local import check |
| Platform | Windows-10-10.0.19045-SP0 | local import check |
| `torch` | 2.16.0+cpu | local import check |
| CUDA available | false | `torch.cuda.is_available()` |
| CUDA device count | 0 | `torch.cuda.device_count()` |
| CPU count | 6 | `os.cpu_count()` |
| Torch threads | 6 | `torch.get_num_threads()` |
| `torch.distributed` available | true | local import check |
| `transformers` | missing | local import check |
| Packed train shards | 8 | local directory listing |
| Pipeline decision | `pipeline_ready` | `data/dataset_pipeline_manifest.json` |
| Live serving model | Ollama `qwen2.5:1.5b` | `docs/MODEL.md` |
| From-scratch prototype | none | repository listing |

## 2. Prototype label

This step trains a randomly initialized tiny decoder-only model. The run
validates data loading, loss computation, checkpointing, resumption, and a
distributed-strategy probe. It does not produce a usable chat model.

## 3. Pre-stated experiment plan

1. Use packed train shards from `data/packed/train`. Do not read test
   shards.
2. Keep the vendored Qwen2.5 tokenizer vocab size. Do not load Qwen
   weights.
3. Initialize a tiny model: hidden size 64, 2 layers, 4 heads, max
   sequence 128. Truncate packed rows to 128 tokens for this prototype
   only.
4. Use seed 20261228.
5. Train 20 optimizer steps on CPU, batch size 1, learning rate 0.001,
   AdamW.
6. Compute next-token cross-entropy on `input_ids`. Do not use the SFT
   `-100` label mask for this pretraining prototype.
7. Record step loss, mean train loss, tokens seen, wall-clock train
   seconds, and tokens per second from measured timers.
8. Save a checkpoint at step 10 and at step 20. Each checkpoint stores
   model, optimizer, step, seed, and config.
9. Resume from the step-10 checkpoint and continue to step 20. Record
   whether the resumed final step equals 20.
10. Probe distributed strategy with `torch.distributed`. If a multi-process
    run is not available on this PC, record the measured failure or the
    single-process result. Do not claim multi-GPU training.
11. Keep checkpoints and packed shards out of Git. Commit the result JSON
    and docs.
12. CI tests may use a synthetic token batch. They must not require the
    full packed corpus.

## 4. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P35-01 | Criteria are frozen before measurement. | Read this document. | Section 4 exists before the result file is written. |
| P35-02 | The run is labeled a prototype. | Read docs and result file. | Both say prototype and do not claim production intelligence. |
| P35-03 | The pipeline feeds training. | Stream packed train shards. | Result records packs read and tokens seen. Test split is unused. |
| P35-04 | Loss is computed and recorded. | Run the trainer. | Result contains finite step losses and a mean train loss. |
| P35-05 | Throughput is measured. | Time the train loop. | Result contains train seconds and tokens per second from that timer. |
| P35-06 | Checkpoint and resumption work. | Save at step 10, resume, finish step 20. | Resumed run reaches step 20 and writes a final checkpoint. |
| P35-07 | Distributed strategy is measured. | Probe `torch.distributed` on this PC. | Result records world size, backend, and whether multi-process training ran. |
| P35-08 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P35-09 | No invented numbers. | Compare published counts with command output. | Every published loss, count, hash, and duration comes from this step's code or recorded run. |

## 5. Out of scope

- Production pretraining
- Qwen fine-tuning
- Prompt 33 architecture research
- Prompt 36 mixed precision and optimizer bake-off
- Live chat model swap
- Hosted AI APIs
- Training on the test split

## 6. Measurement results

Published numbers come from `python training/pretrain_prototype.py`.
Result file: `data/eval/pretrain_prototype_results.json`.

This run is a prototype. It does not claim production intelligence.
Inference calls: 0
Hosted AI API calls: 0
Device: CPU
CUDA available: false
`torch`: 2.16.0+cpu
Parameter count: 9814848
Packs read: 20
Tokens seen: 2560
Test split used: false

| Metric | Measured value |
| --- | --- |
| First step loss | 42.25967788696289 |
| Final step loss | 22.641189575195312 |
| Mean train loss | 29.69164800643921 |
| Train seconds | 11.102459399999134 |
| Tokens per second | 230.57954168246718 |
| Resume from step | 10 |
| Resumed final step | 20 |
| Resume ok | true |

Checkpoint `training/prototype/checkpoints/step-0010.pt`: 117811787 bytes.
Checkpoint `training/prototype/checkpoints/step-0020.pt`: 117811851 bytes.
Those checkpoint files are gitignored.

Distributed probe:

- Backend: gloo
- Single-process all-reduce: 1.0
- Multi-process world size: 2
- Multi-process ran: true
- Worker all-reduce values: 3.0 and 3.0
- CUDA device count: 0

The console also printed socket warnings while Gloo retried the local
process-group connection. The recorded worker reports still succeeded.

Loss fell during these 20 prototype steps. That is a pipeline check, not
evidence of a usable language model.

## 7. Files for this step

- Added `docs/PRETRAINING_PROTOTYPE.md`
- Added `training/pretrain_prototype.py`
- Added `data/eval/pretrain_prototype_results.json`
- Added `tests/test_pretrain_prototype.py`
- Added `scripts/check-pretrain-prototype.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Updated `.gitignore` to ignore `training/prototype/checkpoints/`

Live chat, Qwen weights, and the test split were not changed.

## 8. Commands

```text
python training/pretrain_prototype.py
npm run check:pretrain-prototype
npm run test:pretrain-prototype
npm run check:training-pipeline
npm run test:training-pipeline
npm run test:tokenizer
npm run test:tokenizer-research
npm run check:dataset-governance
npm run test:dataset-governance
npm run check:bengali-corpus
npm run test:bengali-corpus
npm run test:phase1
npm run check:schema
npm run check:memory-schema
npm run check:attachment-schema
npm run format:check
npm run lint
npm run typecheck
npm run build
```

## 8.1 Measurement against pre-stated criteria

| ID | Result |
| --- | --- |
| P35-01 | Pass. Sections 1–4 were written before the prototype run. |
| P35-02 | Pass. Docs and result file label the run as a prototype. |
| P35-03 | Pass. 20 packed train rows were read. Test split unused. |
| P35-04 | Pass. 20 finite step losses and mean train loss were recorded. |
| P35-05 | Pass. Train seconds and tokens per second were recorded from the train timer. |
| P35-06 | Pass. Resume from step 10 reached step 20. |
| P35-07 | Pass. Gloo probe ran with world size 2 on CPU. |
| P35-08 | Pass. Listed commands exited 0. See section 8.2. |
| P35-09 | Pass. Published losses, counts, hashes, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Prototype run | `python training/pretrain_prototype.py` | Exit 0. `prototype=true`. `parameter_count=9814848`. `packs_read=20`. `tokens_seen=2560`. `first_step_loss=42.25967788696289`. `final_step_loss=22.641189575195312`. `mean_train_loss=29.69164800643921`. `train_seconds=11.102459399999134`. `tokens_per_second=230.57954168246718`. `resume_ok=True`. `distributed_multiprocess_ran=True`. `distributed_world_size=2`. Gloo printed three socket warnings for `[DESKTOP-1TQTSNR]:29551` error 10049. Command wall time 22750 ms. |
| Prototype check | `npm run check:pretrain-prototype` | Exit 0. `Pretraining prototype check passed: steps 20, resume_ok true.` Re-run after the docs fill: exit 0. |
| Prototype tests | `npm run test:pretrain-prototype` | Exit 0. 4 tests, OK. Ran 4 tests in 4.065s. Re-run after the docs fill: exit 0, 4 tests, 4.092s. |
| Pipeline check | `npm run check:training-pipeline` | Exit 0. `Training pipeline check passed.` |
| Pipeline tests | `npm run test:training-pipeline` | Exit 0. 8 tests, OK. Ran 8 tests in 0.986s. |
| Tokenizer tests | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.332s. |
| Tokenizer research tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.381s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1404.5151 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3348.9392 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 102 tests, including 8 training-pipeline tests and 4 pretraining-prototype tests. The nested prototype suite ran 4 tests in 3.922s. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 1732ms. TypeScript finished in 2.3s. 28 static pages. |

GitHub Actions was not executed in this step.

## 9. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New Python packages: none. `torch` 2.16.0+cpu was already present.
- Checkpoint bytes: 117811787 and 117811851.
- Train timer: 11.102459399999134 seconds.
- Whole-step duration was not measured.

## 10. Known limitations

- The model is randomly initialized and tiny. It is not a chat model.
- Packed rows were truncated to 128 tokens for this prototype.
- Training used 20 CPU steps only.
- Prompt 33 architecture research was not started.
- Mixed precision and optimizer comparisons belong to Prompt 36.
- Gloo printed local socket warnings before the successful worker reports.
- CI installs `tokenizers` only. If `torch` is missing, the synthetic
  checkpoint test skips. Recorded-result checks still run.
- GitHub Actions was not executed in this step.
- The repository is still not a Git repository.

## 11. Security and privacy implications

- Training read local packed shards derived from licensed train text.
- Checkpoints can contain memorized token patterns from that text. They
  stay gitignored and out of the chat path.
- No hosted training or inference API was called.
- The live Ollama model was not replaced.

## 12. Next-prompt readiness

Prompt 36 is distributed training and optimization. It can reuse this
prototype loop, checkpoint format, and Gloo probe. Prompt 33 was not
started.

## 13. End-of-prompt report

### Files changed

See section 7.

### Behavior delivered

- Froze prototype criteria before measurement.
- Trained a randomly initialized tiny CPU model on packed train shards.
- Recorded finite loss and measured throughput.
- Saved a step-10 checkpoint and resumed training to step 20.
- Probed Gloo with world size 2 on CPU.
- Labeled the run as a prototype. No production intelligence is claimed.

### Tests

See section 8.2.

### Known limitations

See section 10.

### Security and privacy

See section 11.

### Cost

See section 9. Paid cost: 0.

### Next prompt

Prompt 36: distributed training and optimization. Prompt 33 was not started.
