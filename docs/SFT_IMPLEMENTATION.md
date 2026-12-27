# RIKE-AI — Supervised fine-tuning implementation

Date: 2026-12-28
Step: 40 (Supervised fine-tuning implementation)
Revision scope: Preliminary pipeline experiment only. Final SFT is Prompt 99
after Phase 3.
Status: Measurement and recorded tests complete. This run is a preliminary
prototype. It is not final SFT.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/TRAINING_DATA_PIPELINE.md`, `docs/PRETRAINING_PROTOTYPE.md`,
`docs/FINE_TUNING.md`, `docs/MODEL.md`,
`docs/adr/ADR-004-data-and-training-plane.md`,
`training/sft_preliminary_config.json`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Label every artifact as a preliminary prototype. Do not claim production
  intelligence or final SFT.
- Do not train on the test split.
- Do not download Qwen weights, run Colab, or install a paid GPU stack.
- Do not swap the live chat model or tokenizer.
- Do not add model-written training answers.
- Prompt 29, Prompt 31, Prompt 33, Prompt 37, Prompt 38, and Prompt 39
  were not started.

## 1. Current SFT facts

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
| `psutil` | 7.2.2 | local import check |
| `transformers` | missing | local import check |
| `peft` | missing | local import check |
| `trl` | missing | local import check |
| `datasets` | present | local import check |
| Train file | `data/train.jsonl`, 109255163 bytes | local file check |
| Validation file | `data/validation.jsonl`, 12066509 bytes | local file check |
| Test file | `data/eval/eval_full.jsonl`, 12168046 bytes | local file check |
| Packed train shards | 8 | local directory listing |
| Packed validation shards | 2 | local directory listing |
| Packed test shards | 2 | local directory listing |
| Packed train packs | 36482 | `data/dataset_pipeline_manifest.json` |
| Packed validation packs | 4070 | `data/dataset_pipeline_manifest.json` |
| Pipeline decision | `pipeline_ready` | `data/dataset_pipeline_manifest.json` |
| Live serving model | Ollama `qwen2.5:1.5b` | `docs/MODEL.md` |
| Planned fine-tune base | Qwen2.5-7B-Instruct | `docs/MODEL.md` |
| Existing Colab QLoRA script | `training/finetune_colab.py` | repository listing |

## 2. Stage intent and non-guarantees

This preliminary stage is intended to prove that a supervised fine-tuning
loop can:

- read packed train rows and ignore prompt tokens labeled `-100`
- track train loss and validation loss
- write evaluation checkpoints
- stop early from frozen validation-loss rules
- compare pre-train and post-train validation loss

This stage is not intended to produce a chat model. It cannot guarantee:

- better live Ollama replies
- Bengali, English, or mixed-language quality
- safety, refusal, or instruction-following behavior
- that a lower tiny-model validation loss transfers to Qwen2.5-7B-Instruct
- final SFT, which remains Prompt 99

## 3. Pre-stated experiment plan

1. Freeze `training/sft_preliminary_config.json` before training. Record
   the config SHA-256 with the results.
2. Reuse the Prompt 35 tiny decoder: vocab 151665, hidden 64, 2 layers,
   4 heads, max sequence 128. Initialize it randomly. Do not load Qwen
   weights.
3. Stream packed train shards from `data/packed/train`. Evaluate only
   packed validation shards from `data/packed/validation`. Do not read
   packed test shards or `data/eval/eval_full.jsonl` for training or
   early stopping.
4. Truncate packed rows to 128 tokens. Compute next-token cross-entropy
   only on labels that are not `-100`. Skip a row when the truncated
   window has no supervised target.
5. Use seed 20261228, batch size 1, AdamW, learning rate 0.001, and at
   most 20 optimizer steps.
6. Evaluate validation SFT loss before training and every 5 optimizer
   steps, using the first 8 usable validation packs.
7. Write an evaluation checkpoint at step 0 and at every evaluation step.
   Each checkpoint stores model, optimizer, step, seed, and config.
8. Early stopping: after the first post-train evaluation, stop when
   validation loss fails to improve by more than `0.0` for 2 consecutive
   evaluations. Record whether early stopping fired and at which step.
9. Track every train-step loss, every evaluation loss, tokens seen, train
   seconds, and tokens per second from measured timers.
10. Regression comparison: record initial validation loss, best validation
    loss, and final validation loss. Record whether best validation loss
    is lower than the initial validation loss. Do not treat that
    comparison as a live-chat quality result.
11. Keep checkpoints and packed shards out of Git. Commit the frozen
    config, result JSON, and docs.
12. CI tests may use a synthetic token batch. They must not require the
    full packed corpus.

## 4. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P40-01 | Criteria are frozen before measurement. | Read this document. | Section 4 exists before the result file is written. |
| P40-02 | The run is labeled preliminary. | Read docs and result file. | Both say preliminary or prototype and do not claim final SFT or production intelligence. |
| P40-03 | The config is reproducible. | Hash the frozen config. | Result stores the config SHA-256 and the frozen fields. |
| P40-04 | SFT uses supervised labels only. | Train on packed train rows with `-100` ignored. | Result records packs read, supervised tokens, and `test_split_used=false`. |
| P40-05 | Evaluation checkpoints exist. | Save step 0 and later eval checkpoints. | Result lists checkpoint paths, bytes, and steps. |
| P40-06 | Loss is tracked. | Record train-step and validation losses. | Result contains finite train losses and finite validation losses. |
| P40-07 | Early stopping is applied. | Use the frozen patience and min-delta rules. | Result records patience, eval history, and whether early stopping fired. |
| P40-08 | Regression comparison is recorded. | Compare initial, best, and final validation loss. | Result stores those three losses and the measured comparison flag. |
| P40-09 | Intent and non-guarantees are documented. | Read section 2. | Section 2 states intended behavior and what the stage cannot guarantee. |
| P40-10 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P40-11 | No invented numbers. | Compare published counts with command output. | Every published loss, count, hash, and duration comes from this step's code or recorded run. |

## 5. Out of scope

- Final SFT in Prompt 99
- Qwen QLoRA or Colab training
- Prompt 37 checkpoint registry
- Prompt 38 continued pretraining
- Prompt 39 new SFT dataset authoring
- Prompt 33 architecture research
- Live chat model swap
- Hosted AI APIs
- Training or early stopping on the test split

## 6. Measurement results

Published numbers come from `python training/sft_preliminary.py`.
Result file: `data/eval/sft_implementation_results.json`.
Config SHA-256: `f20390c990f575cb96b437115d06c57125cdb7d235a297589b090acafdffd76d`.

This run is a preliminary prototype. It is not final SFT.
It does not claim production intelligence.
Inference calls: 0
Hosted AI API calls: 0
Device: CPU
CUDA available: false
`torch`: 2.16.0+cpu
Parameter count: 9814848
Test split used: false
Packs read: 20
Supervised tokens: 401
Optimizer steps: 20
Train timer: 21.38649880000048 seconds
Supervised tokens per second: 18.750147172289417
The train timer includes evaluation and checkpoint writes.

| Metric | Measured value |
| --- | --- |
| First train loss | 45.912376403808594 |
| Final train loss | 29.82183265686035 |
| Mean train loss | 32.975252628326416 |
| Initial validation loss | 42.179887771606445 |
| Validation loss at step 5 | 37.66768455505371 |
| Validation loss at step 10 | 34.040935754776 |
| Validation loss at step 15 | 31.454514026641846 |
| Best validation loss | 29.067177534103394 |
| Best validation step | 20 |
| Final validation loss | 29.067177534103394 |
| Best better than initial | true |

Early stopping:

- Patience: 2
- Min delta: 0.0
- Stopped early: false
- Stop step: 20

Validation loss improved at every evaluation, so patience never reached 2.

Evaluation checkpoints:

| Path | Bytes | Step |
| --- | --- | --- |
| `training/sft/checkpoints/eval-step-0000.pt` | 39271165 | 0 |
| `training/sft/checkpoints/eval-step-0005.pt` | 117812761 | 5 |
| `training/sft/checkpoints/eval-step-0010.pt` | 117812761 | 10 |
| `training/sft/checkpoints/eval-step-0015.pt` | 117812761 | 15 |
| `training/sft/checkpoints/eval-step-0020.pt` | 117812761 | 20 |

The step-0 checkpoint is smaller because the optimizer had not stored
state yet. Checkpoint files are gitignored.

End memory: RSS 765952000 bytes, peak WSET 861179904 bytes.

The lower tiny-model validation loss is a pipeline check. It is not
evidence of better live chat, safety, or final SFT quality.

## 7. Files for this step

- Added `docs/SFT_IMPLEMENTATION.md`
- Added `training/sft_preliminary.py`
- Added `training/sft_preliminary_config.json`
- Added `data/eval/sft_implementation_results.json`
- Added `tests/test_sft_implementation.py`
- Added `scripts/check-sft-implementation.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Updated `docs/FINE_TUNING.md`
- Updated `.gitignore` to ignore `training/sft/checkpoints/`

Live chat, Qwen weights, Colab QLoRA, and the test split were not changed.

## 8. Commands

```text
python training/sft_preliminary.py
npm run check:sft-implementation
npm run test:sft-implementation
npm run check:distributed-training
npm run test:distributed-training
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
| P40-01 | Pass. Sections 1–4 were written before the experiment. |
| P40-02 | Pass. Docs and result file label the run preliminary and not final SFT. |
| P40-03 | Pass. Config SHA-256 stored with the frozen fields. |
| P40-04 | Pass. 20 train packs and 401 supervised tokens recorded. Test split unused. |
| P40-05 | Pass. Five evaluation checkpoints recorded. |
| P40-06 | Pass. Finite train and validation losses recorded. |
| P40-07 | Pass. Patience 2 and min delta 0.0 applied. Early stopping did not fire. |
| P40-08 | Pass. Initial, best, and final validation losses recorded. Best was lower than initial. |
| P40-09 | Pass. Section 2 states intended behavior and non-guarantees. |
| P40-10 | Pass. Listed commands exited 0. See section 8.2. |
| P40-11 | Pass. Published losses, counts, hashes, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| SFT run | `python training/sft_preliminary.py` | Exit 0. `prototype=true`. `preliminary=true`. `final_sft=false`. `config_sha256=f20390c990f575cb96b437115d06c57125cdb7d235a297589b090acafdffd76d`. `parameter_count=9814848`. `packs_read=20`. `supervised_tokens=401`. `first_train_loss=45.912376403808594`. `final_train_loss=29.82183265686035`. `mean_train_loss=32.975252628326416`. `initial_validation_loss=42.179887771606445`. `best_validation_loss=29.067177534103394`. `final_validation_loss=29.067177534103394`. `best_better_than_initial=True`. `stopped_early=False`. `stop_step=20`. `optimizer_steps=20`. `train_seconds=21.38649880000048`. `tokens_per_second=18.750147172289417`. Command wall time 30210 ms. |
| SFT check | `npm run check:sft-implementation` | Exit 0. `SFT implementation check passed: steps 20, stopped_early false.` Re-run after the docs fill: exit 0. |
| SFT tests | `npm run test:sft-implementation` | Exit 0. 4 tests, OK. Ran 4 tests in 4.133s. Re-run after the docs fill: exit 0, 4 tests, 3.905s. |
| Distributed check | `npm run check:distributed-training` | Exit 0. `Distributed training check passed: baseline_match true, ddp true, fsdp false.` |
| Distributed tests | `npm run test:distributed-training` | Exit 0. 4 tests, OK. Ran 4 tests in 3.933s. |
| Prototype check | `npm run check:pretrain-prototype` | Exit 0. `Pretraining prototype check passed: steps 20, resume_ok true.` |
| Prototype tests | `npm run test:pretrain-prototype` | Exit 0. 4 tests, OK. Ran 4 tests in 3.963s. |
| Pipeline check | `npm run check:training-pipeline` | Exit 0. `Training pipeline check passed.` |
| Pipeline tests | `npm run test:training-pipeline` | Exit 0. 8 tests, OK. Ran 8 tests in 1.003s. |
| Tokenizer tests | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.307s. |
| Tokenizer research tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.420s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1356.8225 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3371.1322 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 110 tests, including 4 SFT implementation tests. Nested SFT suite ran 4 tests in 3.901s. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 5.5s. TypeScript finished in 2.2s. 28 static pages. |

GitHub Actions was not executed in this step.

## 9. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New Python packages: none. `torch` 2.16.0+cpu and `psutil` 7.2.2 were
  already present. `transformers` was not installed.
- Checkpoint bytes: 39271165 and four files of 117812761.
- Train timer: 21.38649880000048 seconds.
- Whole-step duration was not measured.

## 10. Known limitations

- The model is randomly initialized and tiny. It is not a chat model.
- Packed rows were truncated to 128 tokens for this preliminary run.
- Training used 20 CPU steps only.
- Early stopping was armed and did not fire.
- `transformers`, `peft`, and `trl` were missing, so QLoRA was not run.
- Prompt 37, Prompt 38, and Prompt 39 were not started.
- Final SFT remains Prompt 99.
- CI installs `tokenizers` only. If `torch` is missing, the synthetic
  SFT test skips. Recorded-result checks still run.
- GitHub Actions was not executed in this step.
- The repository is still not a Git repository.

## 11. Security and privacy implications

- Training read local packed train shards. Evaluation read packed
  validation shards. Both come from licensed text.
- Checkpoints can contain memorized token patterns from that text. They
  stay gitignored and out of the chat path.
- No hosted training or inference API was called.
- The live Ollama model was not replaced.

## 12. Next-prompt readiness

Prompt 41 is instruction following and tool-call format. Prompt 37,
Prompt 38, and Prompt 39 were not started. Final SFT remains Prompt 99.

## 13. End-of-prompt report

### Files changed

See section 7.

### Behavior delivered

- Froze a reproducible preliminary SFT config and criteria.
- Trained with the packed SFT `-100` label mask.
- Tracked train and validation loss.
- Wrote evaluation checkpoints.
- Applied frozen early-stopping rules.
- Compared initial, best, and final validation loss.
- Documented intended behavior and non-guarantees.
- Did not claim final SFT or production intelligence.

### Tests

See section 8.2.

### Known limitations

See section 10.

### Security and privacy

See section 11.

### Cost

See section 9. Paid cost: 0.

### Next prompt

Prompt 41: instruction following and tool-call format. Final SFT remains
Prompt 99.
