# RIKE-AI — Distributed training and optimization

Date: 2026-12-28
Step: 36 (Distributed training and optimization)
Status: Measurement and recorded tests complete. This run is a prototype.

Sources: `RIKE-AI-FINAL-MASTER-DEVELOPMENT-PLAN.docx`,
`docs/PRETRAINING_PROTOTYPE.md`, `docs/TRAINING_DATA_PIPELINE.md`,
`docs/MODEL.md`, `docs/adr/ADR-004-data-and-training-plane.md`,
`training/distributed_optimize_config.json`.

Hard rules kept in this step:

- No third-party AI inference or agent API.
- Do not invent results, prices, availability, or durations.
- Label every artifact as a prototype. Do not claim production intelligence.
- Do not train on the test split.
- Do not download or fine-tune Qwen weights in this step.
- Do not swap the live chat model or tokenizer.
- Do not claim multi-GPU training on this PC.
- Prompt 29, Prompt 31, and Prompt 33 were not started.

## 1. Current hardware and training facts

These facts were read from the local machine before this step ran the
bake-off.

| Fact | Current value | Source |
| --- | --- | --- |
| Python | 3.14.8 | local import check |
| Platform | Windows-10-10.0.19045-SP0 | local import check |
| `torch` | 2.16.0+cpu | local import check |
| CUDA available | false | `torch.cuda.is_available()` |
| CUDA device count | 0 | `torch.cuda.device_count()` |
| CPU count | 6 | `os.cpu_count()` |
| Torch threads | 6 | `torch.get_num_threads()` |
| RAM bytes | 17034575872 | `psutil.virtual_memory().total` |
| `psutil` | 7.2.2 | local import check |
| `torch.distributed` available | true | local import check |
| DDP import | true | `torch.nn.parallel.DistributedDataParallel` |
| `torch.distributed.fsdp` attribute | false | local import check |
| FSDP class import | true | `torch.distributed.fsdp.FullyShardedDataParallel` |
| CPU bf16 matmul under autocast | `torch.bfloat16` | local dtype probe |
| CPU fp16 matmul under autocast | `torch.float16` | local dtype probe |
| `transformers` | missing | local import check |
| Packed train shards | 8 | local directory listing |
| Pipeline decision | `pipeline_ready` | `data/dataset_pipeline_manifest.json` |
| Live serving model | Ollama `qwen2.5:1.5b` | `docs/MODEL.md` |
| Prompt 35 prototype | complete | `docs/PRETRAINING_PROTOTYPE.md` |

## 2. Prototype label

This step reuses the Prompt 35 randomly initialized tiny decoder. The
bake-off measures mixed precision, gradient accumulation, checkpointing,
optimizer choices, DDP, sharded training, and failure recovery on this
PC. It does not produce a usable chat model.

## 3. Pre-stated experiment plan

1. Freeze `training/distributed_optimize_config.json` before the bake-off.
   Record the config SHA-256 with the results.
2. Reuse the Prompt 35 tiny model: vocab 151665, hidden 64, 2 layers,
   4 heads, max sequence 128. Do not load Qwen weights.
3. Stream packed train shards from `data/packed/train`. Do not read test
   shards. Truncate packed rows to 128 tokens.
4. Use seed 20261228, micro-batch 1, learning rate 0.001, and 4 optimizer
   steps per variant unless a criterion names a different count.
5. Baseline: fp32 AdamW, accumulation 1. Repeat the same baseline once.
   Record whether the two loss lists match exactly.
6. Mixed precision: run CPU autocast bf16 and CPU autocast fp16. Record
   whether each run finished, the measured matmul dtype, peak working set,
   and tokens per second. If a dtype fails, record the measured error.
7. Gradient accumulation: compare accumulation 1 and accumulation 2.
   Record optimizer steps, micro-batches, tokens, peak working set, and
   tokens per second.
8. Optimizers: run AdamW, Adam, and SGD at the same learning rate.
   Record finite loss, peak working set, and tokens per second.
9. Checkpointing: save model, optimizer, step, seed, and config. Record
   checkpoint bytes.
10. Failure recovery: a child process trains to step 2, writes a
    checkpoint, then exits with status 17. The parent restores that
    checkpoint and finishes step 4. Record the child exit status and
    whether recovery reached step 4.
11. Distributed data parallel: run Gloo DDP with world size 2 on CPU.
    Record backend, world size, finite losses, peak working set, and
    tokens per second. Do not claim multi-GPU training.
12. Sharded training: attempt FSDP with Gloo and world size 2. If FSDP
    cannot run on this PC, record the measured failure. Do not claim
    sharding succeeded unless the run finishes.
13. Memory: record `psutil` peak working set bytes for each variant.
    Throughput: record train seconds and tokens per second from measured
    timers.
14. Keep checkpoints and packed shards out of Git. Commit the frozen
    config, result JSON, and docs.
15. CI tests may use a synthetic token batch. They must not require the
    full packed corpus.

## 4. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| P36-01 | Criteria are frozen before measurement. | Read this document. | Section 4 exists before the result file is written. |
| P36-02 | The run is labeled a prototype. | Read docs and result file. | Both say prototype and do not claim production intelligence. |
| P36-03 | Mixed precision is evaluated. | Run CPU bf16 and fp16 autocast variants. | Result records each variant as finished or with a measured error. |
| P36-04 | Gradient accumulation is evaluated. | Run accumulation 1 and 2. | Result records optimizer steps, micro-batches, memory, and throughput for both. |
| P36-05 | Checkpointing is evaluated. | Save a mid-run checkpoint. | Result records checkpoint path, bytes, and step. |
| P36-06 | Optimizer choices are evaluated. | Run AdamW, Adam, and SGD. | Result records finite loss, memory, and throughput for each optimizer. |
| P36-07 | DDP or sharded training is evaluated. | Run Gloo DDP world size 2 and attempt FSDP. | Result records backend, world size, and whether each run finished or failed. No multi-GPU claim. |
| P36-08 | Failure recovery is evaluated. | Child exits 17 after checkpoint; parent resumes. | Result records child status 17 and recovery to step 4. |
| P36-09 | Memory and throughput are benchmarked. | Measure peak working set and tokens per second. | Result contains those measurements for the recorded variants. |
| P36-10 | Configuration is reproducible. | Hash the frozen config and repeat the baseline. | Result stores the config SHA-256 and the two baseline loss lists. |
| P36-11 | Existing verified checks still pass. | Run the commands in section 8. | Listed commands exit 0. |
| P36-12 | No invented numbers. | Compare published counts with command output. | Every published loss, count, hash, and duration comes from this step's code or recorded run. |

## 5. Out of scope

- Production pretraining
- Qwen fine-tuning
- Prompt 33 architecture research
- Prompt 37 immutable checkpoint registry
- Live chat model swap
- Hosted AI APIs
- Training on the test split
- Multi-GPU or CUDA claims

## 6. Measurement results

Published numbers come from `python training/distributed_optimize.py`.
Result file: `data/eval/distributed_training_results.json`.
Config SHA-256: `75383fcce5e9a11a434695058d7a77bfbef1c1fb933325676ecb49344eea5f90`.

This run is a prototype. It does not claim production intelligence.
Inference calls: 0
Hosted AI API calls: 0
Device: CPU
CUDA available: false
CUDA device count: 0
Multi-GPU claimed: false
`torch`: 2.16.0+cpu
Parameter count: 9814848
Test split used: false
Bake-off wall seconds: 120.23219280000012

CPU autocast probe:

- bf16 matmul dtype: `bfloat16`
- fp16 matmul dtype: `float16`

| Variant | Finished | Mean loss | Tokens | Train seconds | Tokens/s | Peak WSET bytes |
| --- | --- | --- | --- | --- | --- | --- |
| baseline fp32 AdamW accum 1 | true | 38.979586601257324 | 512 | 0.7280819999996311 | 703.2174947330925 | 855355392 |
| baseline repeat | true | 38.979586601257324 | 512 | 1.1456323000002158 | 446.9147736144517 | 1098260480 |
| AMP bf16 AdamW | true | 38.9815731048584 | 512 | 43.91589279999971 | 11.658649462774974 | 1362382848 |
| AMP fp16 AdamW | true | 38.97924613952637 | 512 | 40.47086550000131 | 12.651076117954123 | 1539313664 |
| fp32 AdamW accum 2 | true | 38.78068161010742 | 1024 | 1.0619453999988764 | 964.268031106951 | 1648959488 |
| fp32 Adam | true | 38.98044204711914 | 512 | 0.5341038000005938 | 958.6151605725906 | 1712390144 |
| fp32 SGD | true | 41.63429355621338 | 512 | 0.4473251999988861 | 1144.5811682446572 | 1796067328 |

Baseline loss lists matched exactly: true.
Baseline first loss: 42.25967788696289
Baseline final loss: 35.64826583862305

Checkpoint `training/optimize/checkpoints/baseline-step-0004.pt`: 117813425
bytes, step 4.

DDP:

- Backend: gloo
- World size: 2
- Finished: true
- Wall seconds: 6.625689099999363
- Rank 0 tokens/s: 361.0712957138454
- Rank 0 peak WSET bytes: 902668288
- Rank 1 tokens/s: 371.6290271304431
- Rank 1 peak WSET bytes: 932687872
- CUDA device count: 0

The console printed four socket warnings for `[DESKTOP-1TQTSNR]:29561`
error 10049. Both DDP workers still finished.

FSDP:

- Backend: gloo
- World size: 2
- Finished: false
- Wall seconds: 4.788246699999945
- Measured error on both ranks:
  `RuntimeError: FSDP needs a non-CPU accelerator device, but no accelerator device is detected.`

Failure recovery:

- Child exit status: 17
- Checkpoint `training/optimize/checkpoints/recovery-step-0002.pt`:
  117813425 bytes, step 2
- Resumed from step: 2
- Recovered final step: 4
- Resume ok: true
- Final checkpoint `training/optimize/checkpoints/recovery-step-0004.pt`:
  117813489 bytes
- Recovery wall seconds: 13.699469500001214
- Resumed step 3 loss 38.176509857177734 and step 4 loss
  35.64826583862305 matched the baseline step 3 and step 4 losses.

Peak WSET is the process peak at the end of each variant. Later variants
can inherit an earlier peak.

On this CPU-only PC, fp32 AdamW finished with higher measured throughput
than CPU autocast. FSDP did not run. These 4-step losses are a bake-off
check, not evidence of a usable language model.

## 7. Files for this step

- Added `docs/DISTRIBUTED_TRAINING.md`
- Added `training/distributed_optimize.py`
- Added `training/distributed_optimize_config.json`
- Added `data/eval/distributed_training_results.json`
- Added `tests/test_distributed_training.py`
- Added `scripts/check-distributed-training.mjs`
- Updated `package.json`
- Updated `.github/workflows/ci.yml`
- Updated `scripts/run-phase1-tests.mjs`
- Updated `README.md`
- Updated `.gitignore` to ignore `training/optimize/checkpoints/`
- Format repair rewrote `scripts/check-distributed-training.mjs`

Live chat, Qwen weights, and the test split were not changed.

## 8. Commands

```text
python training/distributed_optimize.py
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
| P36-01 | Pass. Sections 1–4 were written before the bake-off. |
| P36-02 | Pass. Docs and result file label the run as a prototype. |
| P36-03 | Pass. CPU bf16 and fp16 autocast variants finished. |
| P36-04 | Pass. Accumulation 1 and 2 recorded steps, micro-batches, memory, and throughput. |
| P36-05 | Pass. Baseline checkpoint recorded path, 117813425 bytes, and step 4. |
| P36-06 | Pass. AdamW, Adam, and SGD recorded finite loss, memory, and throughput. |
| P36-07 | Pass. DDP world size 2 finished. FSDP recorded the measured CPU accelerator error. No multi-GPU claim. |
| P36-08 | Pass. Child exit status 17. Recovery reached step 4. |
| P36-09 | Pass. Peak working set and tokens per second were recorded. |
| P36-10 | Pass. Config SHA-256 stored. Baseline loss lists matched. |
| P36-11 | Pass after the format repair. See section 8.2. |
| P36-12 | Pass. Published losses, counts, hashes, and durations come from the result file or recorded command output. |

## 8.2 Commands

All commands ran from the project root on 2026-12-28.

| Check | Exact command | Outcome |
| --- | --- | --- |
| Bake-off | `python training/distributed_optimize.py` | Exit 0. `prototype=true`. `config_sha256=75383fcce5e9a11a434695058d7a77bfbef1c1fb933325676ecb49344eea5f90`. `parameter_count=9814848`. `baseline_losses_match=True`. `baseline_tokens_per_second=703.2174947330925`. `baseline_peak_wset_bytes=855355392`. `amp_bf16_finished=True`. `amp_fp16_finished=True`. `ddp_finished=True`. `fsdp_finished=False`. `recovery_resume_ok=True`. `recovery_child_exit_status=17`. `wall_seconds=120.23219280000012`. Command wall time 125230 ms. |
| Distributed check | `npm run check:distributed-training` | Exit 0. `Distributed training check passed: baseline_match true, ddp true, fsdp false.` Re-run after the docs fill: exit 0. |
| Distributed tests | `npm run test:distributed-training` | Exit 0. 4 tests, OK. Ran 4 tests in 4.070s. Re-run after the docs fill: exit 0, 4 tests, 3.931s. |
| Prototype check | `npm run check:pretrain-prototype` | Exit 0. `Pretraining prototype check passed: steps 20, resume_ok true.` |
| Prototype tests | `npm run test:pretrain-prototype` | Exit 0. 4 tests, OK. Ran 4 tests in 4.025s. |
| Pipeline check | `npm run check:training-pipeline` | Exit 0. `Training pipeline check passed.` |
| Pipeline tests | `npm run test:training-pipeline` | Exit 0. 8 tests, OK. Ran 8 tests in 0.987s. |
| Tokenizer tests | `npm run test:tokenizer` | Exit 0. 6 tests, OK. Ran 6 tests in 0.304s. |
| Tokenizer research tests | `npm run test:tokenizer-research` | Exit 0. 10 tests, OK. Ran 10 tests in 0.379s. |
| Governance check | `npm run check:dataset-governance` | Exit 0. 24 sources, 10 used, 13 excluded. |
| Governance tests | `npm run test:dataset-governance` | Exit 0. 6 tests passed. Duration 1381.76 ms. |
| Bengali corpus check | `npm run check:bengali-corpus` | Exit 0. Train bn 27450, validation bn 3048, csv 40. |
| Bengali corpus tests | `npm run test:bengali-corpus` | Exit 0. 5 tests passed. Duration 3321.0115 ms. |
| Phase 1 tests | `npm run test:phase1` | Exit 0. `Phase 1 tests passed.` 106 tests, including 4 distributed-training tests. Nested distributed suite ran 4 tests in 3.916s. |
| Schema contract | `npm run check:schema` | Exit 0. |
| Memory schema contract | `npm run check:memory-schema` | Exit 0. |
| Attachment schema contract | `npm run check:attachment-schema` | Exit 0. |
| Format, first run | `npm run format:check` | Exit 1. Prettier reported `scripts/check-distributed-training.mjs`. |
| Format repair | `npx prettier --write scripts/check-distributed-training.mjs` | Exit 0. |
| Format, recorded re-run | `npm run format:check` | Exit 0. `All matched files use Prettier code style!` |
| Lint | `npm run lint` | Exit 0. |
| Typecheck | `npm run typecheck` | Exit 0. |
| Production build | `npm run build` | Exit 0. Compiled successfully in 2.4s. TypeScript finished in 4.2s. 28 static pages. |

GitHub Actions was not executed in this step.

## 9. Cost and resource record

- Paid services used: none. Cost: 0.
- Cloud GPU or Colab: not used.
- Hosted AI API calls: 0.
- Local Ollama inference calls in this step: 0.
- New npm packages: none.
- New Python packages: none. `torch` 2.16.0+cpu and `psutil` 7.2.2 were
  already present.
- Checkpoint bytes: 117813425, 117813425, and 117813489.
- Bake-off timer: 120.23219280000012 seconds.
- Whole-step duration was not measured.

## 10. Known limitations

- The model is randomly initialized and tiny. It is not a chat model.
- Each variant used 4 optimizer steps on CPU only.
- CPU autocast finished, but measured throughput was lower than fp32 on
  this PC.
- FSDP requires a non-CPU accelerator on this `torch` build.
- Peak WSET is a process peak, not an isolated per-variant allocation.
- Prompt 33 architecture research was not started.
- Prompt 37 owns immutable checkpoint registry work.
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

Prompt 37 is checkpointing and experiment tracking. It can reuse this
checkpoint payload, config hash, and recovery path. Prompt 33 was not
started.

## 13. End-of-prompt report

### Files changed

See section 7.

### Behavior delivered

- Froze a reproducible bake-off config and criteria before measurement.
- Measured mixed precision, gradient accumulation, AdamW, Adam, and SGD.
- Saved checkpoints and recovered after a child process exit 17.
- Ran Gloo DDP with world size 2 on CPU.
- Recorded the measured FSDP failure on this CPU-only PC.
- Benchmarked peak working set and tokens per second.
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

Prompt 37: checkpointing and experiment tracking. Prompt 33 was not started.
