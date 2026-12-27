# Model strategy and ownership decision

## Decision

Keep **strategy B, legal adaptation of an open-weight model**, as RIKE-AI's recommended product path. Do not merge it with strategy A. Strategy A means training useful foundation weights from random initialization; the existing tiny CPU pretraining exercise is only a prototype and is not evidence that A can produce a usable chat model.

This is a direction, not approval to download or train a new model, spend money, or release an adapter. Before a product run, verify the exact base revision and license, clear each data source and personal-data concern, freeze a multilingual evaluation set, and approve a resource plan. If those gates fail, keep the current self-hosted model and defer adaptation. Do not claim quality improvement until the same held-out evaluation is run before and after adaptation.

The current project plan names Qwen2.5-7B-Instruct. Its model card identifies Apache-2.0, but a model-card label is not a substitute for preserving and reviewing the exact downloaded revision's license and notices. Apache-2.0 grants permissions subject to its terms; it does not transfer ownership of the upstream model to RIKE-AI. See [the model card](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct), [the publisher's Qwen repository](https://github.com/QwenLM/Qwen), and the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0.html).

## Step 08 feasibility update (2026-12-28)

The self-hosted feasibility spike checked current open-weight candidates and
licenses in `docs/MODEL_FEASIBILITY.md`. All candidates are borrowed upstream
weights, not original RIKE-AI weights. The decision keeps borrowed
`Qwen2.5-1.5B-Instruct` (`qwen2.5:1.5b`) live for now, keeps
`Qwen2.5-7B-Instruct` as the planned adaptation base, and names `Qwen3.5-2B`
(Apache-2.0, Bengali listed, 262,144 native context) as the first candidate
to trial after a pinned download, local measurement, tokenizer/adapter work,
and a fixed Bengali/English/Banglish evaluation. Gemma 4 is Apache-2.0;
Gemma 3 remains under Gemma Terms of Use. Llama 3.2, Phi-4-mini, and
SmolLM2-1.7B are not recommended for Bengali-first use. No model was
downloaded, swapped, or run in that step.

## Distinct strategies

| Dimension | A. Train from random initialization | B. Adapt a legally usable open-weight model |
| --- | --- | --- |
| Starting point | Initialize architecture weights randomly; pretrain on a broad, high-quality, multilingual corpus, then post-train for instructions and chat. | Start from a pinned pretrained or instruction-tuned base; continue pretraining only if justified, then fine-tune (for example, QLoRA/SFT) on reviewed task data. |
| Ownership | No third-party base weights are inherited. RIKE-AI can own project-authored code and datasets where rights permit. Rights in trained weights and source data remain jurisdiction- and contract-dependent; training from scratch does not make third-party data unrestricted. | The upstream owner retains the base model rights. RIKE-AI receives only the permissions the exact license grants. Project-authored training code/data remain separately governed. Adapter ownership and distribution rights depend on the base license, data rights, and applicable law; do not call the whole base model RIKE-AI-owned. |
| Licensing | No base-model license, but all corpus, tokenizer, code, dependency, and evaluation licenses still need review. Track attribution, share-alike, personal data, deletion, and memorization risks. | Review the base model, tokenizer, code, quantization/conversion, and data terms separately. Pin revision and checksums; preserve license and notices. Apache-2.0 is the current planned Qwen2.5-7B-Instruct label, subject to exact-revision verification. |
| Compute | Highest burden. Useful capability requires large-scale pretraining and post-training; the current tiny CPU prototype does not approximate this as a product run. It needs a planned accelerator fleet, storage, networking, checkpointing, and repeatable distributed training. | Lower training burden in relative terms because pretrained capability is reused. Fine-tuning still needs suitable accelerator memory and storage. Serving the chosen base can remain expensive or unavailable on the target host and must be measured separately. |
| Data | Needs a broad, clean, deduplicated, multilingual token corpus plus instruction/alignment data and careful held-out splits. RIKE-AI's current curated set is not a stated foundation-pretraining corpus. | Can use the upstream model's learned general capability and focus on approved Bengali, English, mixed-language, and product tasks. Existing project data pipeline has recorded train/validation/eval splits, but source legal and personal-data review is still open; no model-written answers are allowed. |
| Schedule | Longest and least predictable path: architecture, tokenizer, corpus rights and build, distributed pretraining, post-training, evaluation, safety, serving, and release gates. No duration is estimated here. | Shorter path in scope, not a promised duration: license/data gate, pinned base, adapter run, evaluation, serving integration, and release gate. Existing notebook and data pipeline are groundwork only; the QLoRA run has not been completed. No duration is estimated here. |
| Quality | Starts without learned language capability. Final quality depends on scale, data quality, training stability, post-training, and evaluation. A small scratch model is likely to be a prototype, not a product foundation model. | Inherits the base's existing capabilities, but Bengali/mixed-language fit and task quality are not guaranteed. Fine-tuning can fail to help or regress general behavior. Compare on fixed, held-out Bengali, English, Banglish, safety, and regression probes. |
| Operational cost | Highest continuing burden: accelerator capacity, data storage and transfer, distributed jobs, retries, checkpoint retention, model serving, monitoring, and specialist maintenance. No price or throughput estimate is available. | Training operations are narrower, but deployment still includes base weights, adapter or merged artifact, compatible runtime, model storage, inference hardware, monitoring, and license/compliance tracking. Cost depends on measured host/runtime and traffic; no price is estimated. |

## Project evidence and recommendation rationale

- The live app currently uses self-hosted Ollama `qwen2.5:1.5b`; it is not the proposed 7B training base.
- The repository plans Qwen2.5-7B-Instruct and records its model-card license as Apache-2.0. Verify the exact artifact and its notices at acquisition time.
- The project records 58,078 training rows, 6,454 validation rows, and 6,190 held-out evaluation rows. These counts do not establish that the data is sufficiently broad or legally cleared for a foundation-model run.
- The training pipeline and QLoRA notebook exist, but the product fine-tuning run has not been completed. The host has no NVIDIA GPU; the available free hosted GPU is not guaranteed and no paid compute is approved.
- A separate random-init prototype was trained on CPU for 20 steps with a tiny architecture and 128-token truncation. Its docs explicitly state it is not a chat model. This is implementation evidence only, not evidence for A's product quality or economics.
- Project records still require legal review for personal data and source licenses. That gate applies to either path.

Given these constraints, B is the proportionate path to evaluate first: it builds on existing project data and scripts and reuses a general model rather than requiring a foundation-scale corpus and training program. Keep A as a separate future program only if RIKE-AI later has rights-cleared broad data, dedicated compute, expert ownership, and an evaluation plan. Do not describe B as owning the upstream base or A as already demonstrated by the tiny prototype.

## Pre-stated gates and measurements

| Gate | Evidence required before a product decision | Pass condition |
| --- | --- | --- |
| License and provenance | Exact model revision, license text, notices, tokenizer/code terms, data inventory, personal-data review, and deletion/retention basis. | Every included artifact has a reviewed permission basis and required notices; no unresolved source is silently included. |
| Resource plan | Measured model/adapter storage, accelerator availability, training configuration, checkpoint storage, serving target, and approved spend (if any). | The run fits a confirmed environment and any paid resource has an explicit approval and recorded cost. Unknown values stay unknown. |
| Reproducibility | Pinned base digest, code/dependency versions, data manifest and hashes, config, seed, and result artifacts. | A reviewer can identify exactly which inputs produced the adapter and reproduce the run within stated environment limits. |
| Quality and safety | Frozen held-out Bengali, English, Banglish, mixed-language, safety, and general regression probes; baseline and adapted runs. | Report actual measured results and failures. Release only if agreed thresholds are met; do not infer improvement from training loss alone. |
| Release/rollback | Signed-off artifact manifest, license/notices, compatible serving test, monitored canary, and retained previous model reference. | Rollback to the prior model is documented and verified before deployment. |

No threshold score, resource price, duration, or quality result is supplied by this strategy document. Freeze numerical thresholds and measure them before a future training run.

## Cost and resource record

- Work in this strategy step: documentation and static contract test only.
- New paid services, hosted training/inference, GPU jobs, model downloads, and model runs: none.
- New dependencies: none.
- Monetary cost: no charge was incurred in this step. No future training or serving price is estimated or approved here.
- Runtime or training duration: not measured in this step.

## Security and privacy implications

Both paths can memorize personal or licensed training text. Restrict raw data and checkpoints, keep provenance and access logs, honor deletion obligations, and run memorization/privacy probes. Pin model artifacts and verify checksums to reduce substitution and supply-chain risk. Keep training offline from the chat request path. This strategy adds no third-party AI inference or agent API.

## Next-prompt readiness

Next work can make a candidate and data license manifest, close the project data review gaps, and define a frozen evaluation set. The decision remains B as the first path to evaluate; actual adaptation, model selection, and deployment stay blocked on the gates above. A remains a separate strategy and is not authorized by this recommendation.

## End-of-prompt report

- Files changed: `docs/MODEL_STRATEGY.md`, `docs/MODEL.md`, `tests/model-strategy.test.mjs`, and `package.json`.
- Behavior delivered: two independent model strategies with a comparison of ownership, licensing, compute, data, schedule, quality, and operational cost; a gated recommendation for B; measured-evidence criteria; cost/resource and privacy records.
- Verification: `npm.cmd run test:model-strategy` passed 2/2; `npm.cmd run check:dataset-governance` passed (24 sources, 10 used, 13 excluded); `npm.cmd run test:tokenizer` passed 6/6; `npm.cmd run typecheck`, `npm.cmd run lint`, and the targeted Prettier check passed.
- Regression limitations observed: `npm.cmd run test:dataset-governance` passed 5/6 and failed its child-process exit-code assertion (`null` instead of `0`) on Windows, while the standalone governance check passed. `npm.cmd run test:pretrain-prototype` failed in the synthetic checkpoint test because its Windows temporary directory was unavailable/permission-denied.
- Known limits: no model run, legal opinion, quality result, price, or schedule estimate is produced. Exact candidate license and project data rights require review at the pinned artifact/source revision.
- Next-prompt readiness: license manifest and held-out evaluation planning can proceed; training or release still needs the stated gates.
