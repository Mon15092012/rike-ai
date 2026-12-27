# RIKE-AI — Self-hosted model feasibility spike

Date: 2026-12-28
Step: 08 (master-plan item 14: Self-hosted model feasibility spike)
Status: Feasibility review and recorded checks complete. No model was downloaded, swapped, or run.

Scope: Evaluate legally usable self-hosted open-weight candidates as temporary
development foundations. Verify license terms, commercial restrictions,
redistribution conditions, hardware needs, context limits, language
performance, and provenance. Report borrowed weights explicitly.

Hard rules kept in this step:

- No third-party AI inference or agent API is introduced.
- No model is downloaded, pulled, swapped, or run in this step.
- No result, price, availability, or duration is invented.
- Every candidate is a borrowed upstream model. No candidate is original
  RIKE-AI weights.
- The spike is a factual and license review, not legal advice. Re-verify the
  exact license text and revision at acquisition time.

## 1. Borrowed weights

**Borrowed weights are in use.** The live app runs Ollama `qwen2.5:1.5b`
(upstream `Qwen/Qwen2.5-1.5B-Instruct`). The planned fine-tune base
`Qwen2.5-7B-Instruct` is also an upstream model. Both are borrowed weights,
not original RIKE-AI weights.

All candidates below are borrowed upstream open-weight models. None is
original RIKE-AI weights. A future fine-tuned adapter would be a derivative of
a borrowed base model, not an original RIKE-AI base model. The manifest
`data/model_feasibility.json` marks every candidate with
`weights_origin: "borrowed"` and `original_rike_ai_weights: false`; the check
script and tests enforce this.

## 2. Local host and current model provenance

Measured on 2026-12-28 with read-only local commands:

| Fact | Value | Source |
| --- | --- | --- |
| Platform | Windows-10-10.0.19045-SP0 | `platform.platform()` |
| CPU count | 6 | `os.cpu_count()` |
| RAM | 17,034,575,872 bytes (17.035 GB decimal; 15.86 GiB) | `wmic computersystem get TotalPhysicalMemory` |
| NVIDIA GPU | none; CUDA unavailable | Local check; `docs/PREFERENCE_DATA.md` records CUDA false |
| Video RAM / unified memory | not applicable on the checked CPU-only path | Local check |

Current Ollama inventory from `GET http://127.0.0.1:11434/api/tags` (read-only)
on 2026-12-28:

| Ollama model | Size (bytes) | Digest | Quantization | Ollama context length | Used by app |
| --- | ---: | --- | --- | ---: | --- |
| `qwen2.5:1.5b` | 986,061,892 | `65ec06548149b04c096a120e4a6da9d4017ea809c91734ea5631e89f96ddc57b` | Q4_K_M | 32,768 | Yes, current live model |
| `qwen3` not installed | — | — | — | — | No |
| `gemma` not installed | — | — | — | — | No |
| `moondream:latest` | 1,738,451,197 | `55fc3abd386771e5b5d1bbcc732f3c3f4df6e9f9f08f1131f9cc27ba2d1eec5b` | Q4_0 | 2,048 | No |
| `qwen2:1.5b` | 934,964,102 | `f6daf2b25194025ae2d5288f2afd041997ce48116807a3b612c1a96b09bec03a` | Q4_0 | 32,768 | No |
| `qwen2:0.5b` | 352,164,041 | `6f48b936a09f7743c7dd30e72fdb14cba296bc5861902e4d0c387e8fb5050b39` | Q4_0 | 32,768 | No |
| `hermes3:latest` | 4,661,227,243 | `4f6b83f30b62bc3d0cf9be09266db222805ee815c8fd7d8b38f863f655be78b7` | Q4_0 | 131,072 | No |

Only `qwen2.5:1.5b` is the current live selection. Its file bytes and digest
agree with the local Ollama metadata and `docs/TOKENIZATION.md`. The other
installed models were not selected, evaluated, or changed in this step.
`docs/MODEL_ADAPTER.md` notes the adapter has one local Ollama implementation
and the current app model map lists older Qwen2 and Hermes fallbacks. Tighten
those fallbacks in a later step so a Bengali-first foundation cannot fall back
to a model without Bengali support.

## 3. Method and evidence levels

The facts below come from three separate evidence levels:

1. **Primary publisher sources** (model cards, license texts, publisher blogs):
   license terms, parameter counts, context limits, language claims, release
   dates, and weight provenance. All pages were read on 2026-12-28.
2. **Peer-reviewed benchmark**: BnMMLU (Findings of ACL 2026, "BnMMLU:
   Measuring Massive Multitask Language Understanding in Bengali",
   `https://aclanthology.org/2026.findings-acl.593.pdf`). Table 9 reports
   0-shot Direct (Non-Reasoning) accuracy on BnMMLU-FULL; the paper's random
   baseline is 25%. The paper evaluated open models at native precision on
   GPU nodes, not on this project's CPU or a quantized local runtime.
3. **Third-party benchmark blog**: "LilTii: A 0.6B Bengali Language Model that
   Outperforms Qwen" (`https://huggingface.co/blog/Polygl0t/liltii`, published
   2026-03-05). It reports BanglaMMLU 5-shot normalized accuracy for several
   small models. It is not peer reviewed. It is not a measurement by this project.
   BanglaMMLU (TituLLMs) and BnMMLU are different benchmarks, so their
   scores must not be compared as one scale.

The project's existing local check `data/eval/base_summary.txt` used the
installed `qwen2.5:1.5b` model on 23 evaluation items: 18 auto-scored items,
7 auto-score hits, 0 errors; OASST2 replies were saved for human review and not
auto-scored. That is the only recorded local model measurement in the checked
repo. It is small, not a Bengali-specific benchmark, and is not comparable to
BnMMLU or BanglaMMLU.

This step made no model generation call. Network use was limited to reading
the cited public pages. No model weights were downloaded.

## 4. Candidate summary

| Candidate | Role | License | Params (B) | Context (native) | Bengali evidence |
| --- | --- | --- | ---: | ---: | --- |
| Qwen2.5-1.5B-Instruct | current live model | Apache-2.0 | 1.54 | 32,768 | BanglaMMLU 35% (third-party 5-shot) |
| Qwen2.5-7B-Instruct | planned fine-tune base | Apache-2.0 | 7.61 | 32,768; 131,072 via YaRN | no verified score in checked sources |
| Qwen3-1.7B | trial candidate | Apache-2.0 | 1.7 | 32,768 | BnMMLU 36.25% (0-shot Direct NR) |
| Qwen3-4B | trial candidate | Apache-2.0 | 4.0 | 32,768; 131,072 with YaRN | BnMMLU 47.27% (0-shot Direct NR) |
| Qwen3.5-2B | primary next trial candidate | Apache-2.0 | 2 (LM) | 262,144 | Bengali listed; no verified Bengali score |
| Qwen3.5-4B | alternative | Apache-2.0 | 4 (LM) | 262,144; up to 1,010,000 extensible | Bengali listed; no verified Bengali score |
| Gemma-4-E2B | secondary trial candidate | Apache-2.0 | 5.1 stored (2.3 effective) | 128K | 140+ pretrained, 35+ out-of-the-box; Bengali not named; no verified score |
| Gemma-4-E4B | alternative | Apache-2.0 | 8 stored (4.5 effective) | 128K | 140+ pretrained, 35+ out-of-the-box; Bengali not named; no verified score |
| Gemma-3-1B-IT | alternative | Gemma Terms of Use | 1 (label) | 32K | BanglaMMLU 31% (third-party 5-shot) |
| Gemma-3-4B-IT | alternative | Gemma Terms of Use | 4 (label) | 128K | BnMMLU 44.07% (0-shot Direct NR) |
| Llama-3.2-1B-Instruct | not recommended for Bengali-first | Llama 3.2 Community License | 1.23 | 128K | Bengali not officially supported; BnMMLU 26.69% |
| Llama-3.2-3B-Instruct | not recommended for Bengali-first | Llama 3.2 Community License | 3.21 | 128K | Bengali not officially supported; BnMMLU 37.68% |
| Phi-4-mini-instruct | not recommended for Bengali-first | MIT | 3.8 | 128K | Bengali not in 23 listed languages; no verified score |
| SmolLM2-1.7B-Instruct | not recommended for Bengali-first | Apache-2.0 | 1.7 | 8,192 | English-only model card limitation; no verified score |

Context notes: Qwen2.5-1.5B is 32,768 per the model-card section and Ollama;
the card's general introduction mentions up to 128K. Qwen3.5-2B and 4B cards
state 262,144 native context; the 4B card states extensibility to 1,010,000.
The app's serving window stays 4,096 in this step. Cards stating "128K" or
"32K" are recorded as 128,000 or 32,000 in the manifest; the exact tokenizer
limit was not verified for those cards.

## 5. License terms, commercial restrictions, and redistribution conditions

All license facts below were read on 2026-12-28. License terms can change;
Gemma terms changed between Gemma 3 and Gemma 4. Re-read the exact license at
acquisition time and keep the license text with any distributed weights.

### Apache License 2.0 — Qwen2.5-1.5B-Instruct, Qwen2.5-7B-Instruct, Qwen3-1.7B, Qwen3-4B, Qwen3.5-2B, Qwen3.5-4B, Gemma-4-E2B, Gemma-4-E4B, SmolLM2-1.7B-Instruct

- Commercial use: **allowed**.
- Redistribution conditions: give recipients a copy of the Apache License
  2.0; put prominent change notices in modified files; keep copyright, patent,
  trademark, and attribution notices from the source; include any NOTICE file
  contents if the work has one; do not use licensor trademarks except for
  reasonable description of origin.
- Source: `https://www.apache.org/licenses/LICENSE-2.0`. Qwen cards link their
  own LICENSE files; the Gemma 4 model card says "License: Apache 2.0" and
  links `https://gemma.ai/resources/apache-2/`, which contains the Apache 2.0
  text. Qwen3.5 release notes say the open-weight models are Apache 2.0.
- Scope note: the license covers the published model weights. Training data,
  third-party code, and any separately downloaded artifacts still need their
  own review before redistribution.

### Gemma Terms of Use — Gemma-3-1B-IT, Gemma-3-4B-IT

- Commercial use: **allowed with conditions**. The terms grant use,
  reproduction, modification, and distribution subject to conditions; no clause
  bans commercial use. The page was last modified 2026-04-01 and says Gemma 4
  has a separate license; Gemma 3's model card still links these terms.
- Redistribution conditions: include the Section 3.2 use restrictions as an
  enforceable provision in any agreement governing use or distribution and
  notify later users of them; give recipients a copy of the agreement; mark
  modified files with prominent notices; for non-hosted distributions include a
  Notice text file with the exact statement "Gemma is provided under and
  subject to the Gemma Terms of Use found at gemma.ai/resources/terms".
- Use restrictions: comply with the Gemma Prohibited Use Policy and applicable
  law. Google may update or restrict usage; on termination, delete and stop
  use and distribution of all copies. Google claims no rights in outputs. No
  trademark rights are granted.
- Source: `https://ai.google.dev/gemma/terms`. Last modified 2026-04-01.
- Gemma 4 update: Gemma 4 uses Apache 2.0, not these terms. Prefer the Apache
  2.0 Gemma 4 candidates over the older Gemma 3 candidates when a Gemma model
  is chosen, subject to the other findings below.

### Llama 3.2 Community License Agreement — Llama-3.2-1B-Instruct, Llama-3.2-3B-Instruct

- Commercial use: **allowed with conditions**, with a threshold. If monthly
  active users of the licensee and its affiliates exceeded 700 million in the
  preceding calendar month at the release date, a separate license from Meta is
  required.
- Redistribution conditions: include a copy of the agreement; prominently
  display "Built with Llama"; include "Llama" at the beginning of any AI model
  name created, trained, fine-tuned, or improved using Llama Materials or
  outputs; keep the Notice attribution text ("Llama 3.2 is licensed under the
  Llama 3.2 Community License, Copyright (c) Meta Platforms, Inc. All Rights
  Reserved."); comply with the Acceptable Use Policy and trade laws. No
  trademark license is granted. Governed by California law.
- Source: `https://www.llama.com/llama3_2/license/`. Version release date:
  2024-09-25.

### MIT License — Phi-4-mini-instruct

- Commercial use: **allowed**.
- Redistribution condition: include the copyright notice and permission
  notice in all copies or substantial portions of the software.
- Source: model card `https://huggingface.co/microsoft/Phi-4-mini-instruct`
  and its LICENSE file (license metadata: MIT). The card says nothing in the
  card is a restriction or modification of the license.

### Qwen Research License — Qwen2.5-3B-Instruct (excluded)

- Commercial use: **not allowed**. The license defines "Non-Commercial" as
  research or evaluation purposes only and requires a license request to
  Alibaba Cloud for commercial use.
- Redistribution conditions: give recipients a copy of the agreement, mark
  modified files, and retain the attribution Notice text file.
- Source: `https://huggingface.co/Qwen/Qwen2.5-3B-Instruct/blob/main/LICENSE`.
- Result: excluded from product serving and product data generation.

## 6. Language performance

Bengali-first use is a hard product requirement. Publisher language claims and
measured benchmark evidence are recorded separately.

| Candidate | Benchmark | Score | Setting | Evidence |
| --- | --- | ---: | --- | --- |
| Qwen3-4B | BnMMLU-FULL | 47.27% | 0-shot Direct (Non-Reasoning) | Peer-reviewed BnMMLU Table 9 |
| Gemma-3-4B-IT | BnMMLU-FULL | 44.07% | 0-shot Direct (Non-Reasoning) | Peer-reviewed BnMMLU Table 9 |
| Llama-3.2-3B-Instruct | BnMMLU-FULL | 37.68% | 0-shot Direct (Non-Reasoning) | Peer-reviewed BnMMLU Table 9 |
| Qwen3-1.7B | BnMMLU-FULL | 36.25% | 0-shot Direct (Non-Reasoning) | Peer-reviewed BnMMLU Table 9 |
| Llama-3.2-1B-Instruct | BnMMLU-FULL | 26.69% | 0-shot Direct (Non-Reasoning) | Peer-reviewed BnMMLU Table 9 |
| Qwen2.5-1.5B-Instruct | BanglaMMLU | 35% | 5-shot | Third-party LilTii blog (0.35 normalized accuracy) |
| Gemma-3-1B-IT | BanglaMMLU | 31% | 5-shot | Third-party LilTii blog (0.31 normalized accuracy) |

Key reading of this evidence:

- Qwen3-4B has the highest recorded BnMMLU score among the small candidates
  checked (47.27%). Qwen3-1.7B (36.25%) and Gemma-3-4B-IT (44.07%) sit below
  it and above random (25%) in this benchmark.
- Qwen3.5 small models (Qwen3.5-2B and Qwen3.5-4B) list Bengali in Qwen's
  language coverage (201 languages and dialects per the Qwen3.5 blog), but no
  per-checkpoint Bengali benchmark score was located in the checked sources.
  The Qwen3.5 cards give general benchmark tables, not Bengali scores.
- Gemma 4 cards claim multilingual support (140+ languages pre-trained, 35+
  out-of-the-box) without naming Bengali in the extracted card text, and no
  verified Bengali benchmark for Gemma 4 was located in the checked sources.
- Llama 3.2 officially supports 8 languages and does not include Bengali. Its
  measured BnMMLU scores (26.69% for 1B, 37.68% for 3B) reflect that limit;
  1B is close to the 25% random baseline.
- Phi-4-mini-instruct lists 23 languages without Bengali and says it is trained
  primarily on English text. SmolLM2-1.7B-Instruct says it primarily understands
  and generates English. Neither is suitable as a Bengali-first temporary
  foundation.
- These benchmark numbers are published results from other environments. They
  are not local CPU, quantized, or RIKE-AI product measurements and do not
  establish reply quality for RIKE-AI. A fixed Bengali/English/Banglish probe
  set must be run locally before any model becomes the live model.

Tokenization note: the project vendored the Qwen2.5 tokenizer and decided to
retain it for adaptation (`docs/TOKENIZER_RESEARCH.md`). Qwen3, Qwen3.5, Gemma,
Llama, Phi, and SmolLM2 use different tokenizers and chat templates. The
current adapter metadata (`tokenizerId: "qwen2.5"`, `promptFormat: "qwen-chat"`)
and context counting are Qwen2.5-specific. A candidate swap is not a drop-in
change: it needs tokenizer/prompt-format support, context-count tests, and
adapter metadata updates.

## 7. Hardware and context

Weight floors use the project formula from `docs/COMPUTE_BUDGET_ASSESSMENT.md`:
BF16 = 2 bytes per parameter; ideal 4-bit = 0.5 bytes per parameter. Each floor
excludes KV cache, activations, runtime workspaces, quantization overhead, and
(for multimodal models) vision/audio encoders. They are capacity-planning
arithmetic, not measured runtime memory. The host has 17.035 GB decimal RAM
and no NVIDIA GPU.

| Candidate | Weight basis | BF16 floor (GB) | 4-bit floor (GB) | BF16 share of host RAM | Local fit note |
| --- | --- | ---: | ---: | ---: | --- |
| Qwen2.5-1.5B-Instruct | 1.54B total | 3.08 | 0.77 | 18.1% | Installed Q4_K_M file is 0.986 GB; current CPU serving works in the project's local checks |
| Qwen2.5-7B-Instruct | 7.61B total | 15.22 | 3.805 | 89.3% | BF16 leaves little RAM before KV cache; 4-bit may fit but speed is unmeasured; not downloaded |
| Qwen3-1.7B | 1.7B total | 3.4 | 0.85 | 20.0% | Fits floor arithmetic; runtime unmeasured |
| Qwen3-4B | 4.0B total | 8.0 | 2.0 | 47.0% | Fits floor arithmetic; runtime unmeasured |
| Qwen3.5-2B | 2B LM only | 4.0 | 1.0 | 23.5% | Vision encoder and KV cache not included; runtime unmeasured |
| Qwen3.5-4B | 4B LM only | 8.0 | 2.0 | 47.0% | Vision encoder and KV cache not included; runtime unmeasured |
| Gemma-4-E2B | 5.1B with embeddings | 10.2 | 2.55 | 59.9% | Vision/audio encoders (~450M) and KV cache not included; runtime unmeasured |
| Gemma-4-E4B | 8B with embeddings | 16.0 | 4.0 | 93.9% | BF16 nearly fills host RAM before encoders/KV cache; 4-bit floor 4.0 GB; runtime unmeasured |
| Gemma-3-1B-IT | 1B label | 2.0 | 0.5 | 11.7% | Approximate size label; runtime unmeasured |
| Gemma-3-4B-IT | 4B label | 8.0 | 2.0 | 47.0% | Approximate size label; runtime unmeasured |
| Llama-3.2-1B-Instruct | 1.23B total | 2.46 | 0.615 | 14.4% | Fits floor arithmetic; runtime unmeasured |
| Llama-3.2-3B-Instruct | 3.21B total | 6.42 | 1.605 | 37.7% | Fits floor arithmetic; runtime unmeasured |
| Phi-4-mini-instruct | 3.8B total | 7.6 | 1.9 | 44.6% | Fits floor arithmetic; model card default uses flash attention on GPUs; CPU path unmeasured |
| SmolLM2-1.7B-Instruct | 1.7B label | 3.4 | 0.85 | 20.0% | Fits floor arithmetic; runtime unmeasured |

Context limits are in section 4. Larger native context does not mean the host
can serve that context: KV-cache memory grows with context length and was not
measured here. The app's serving window remains 4,096 tokens, set in
`src/lib/ai/assemble.ts` and passed by the chat route.

No download, load, or speed test was run for any candidate other than the
already installed `qwen2.5:1.5b`. No latency, throughput, or availability
number is claimed.

## 8. Provenance

| Candidate | Publisher | Upstream repository | Base / release note | Local status |
| --- | --- | --- | --- | --- |
| Qwen2.5-1.5B-Instruct | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct` | base `Qwen/Qwen2.5-1.5B`; Qwen2.5 release 2024-09 | Installed as `qwen2.5:1.5b`, digest recorded in section 2 |
| Qwen2.5-7B-Instruct | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen2.5-7B-Instruct` | base `Qwen/Qwen2.5-7B`; 2024-09 | Not downloaded; planned fine-tune base |
| Qwen3-1.7B | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen3-1.7B` | base `Qwen/Qwen3-1.7B-Base`; Qwen3 2025 | Not downloaded |
| Qwen3-4B | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen3-4B` | base `Qwen/Qwen3-4B-Base`; Qwen3 2025 | Not downloaded |
| Qwen3.5-2B | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen3.5-2B` | base `Qwen/Qwen3.5-2B-Base`; released 2026-03-02 | Not downloaded |
| Qwen3.5-4B | Alibaba Cloud / Qwen | `https://huggingface.co/Qwen/Qwen3.5-4B` | base `Qwen/Qwen3.5-4B-Base`; released 2026-03-02 | Not downloaded |
| Gemma-4-E2B | Google DeepMind | `https://huggingface.co/collections/google/gemma-4` | Gemma 4 release 2026-03-31 per releases page; launch blog 2026-04-02 | Not downloaded |
| Gemma-4-E4B | Google DeepMind | `https://huggingface.co/collections/google/gemma-4` | Gemma 4 release 2026-03-31 per releases page; launch blog 2026-04-02 | Not downloaded |
| Gemma-3-1B-IT | Google DeepMind | `https://huggingface.co/google/gemma-3-1b-it` | Gemma 3 release 2025-03-10 | Not downloaded |
| Gemma-3-4B-IT | Google DeepMind | `https://huggingface.co/google/gemma-3-4b-it` | Gemma 3 release 2025-03-10 | Not downloaded |
| Llama-3.2-1B-Instruct | Meta | `https://huggingface.co/meta-llama/Llama-3.2-1B-Instruct` | base `meta-llama/Llama-3.2-1B`; release 2024-09-25 | Not downloaded |
| Llama-3.2-3B-Instruct | Meta | `https://huggingface.co/meta-llama/Llama-3.2-3B-Instruct` | base `meta-llama/Llama-3.2-3B`; release 2024-09-25 | Not downloaded |
| Phi-4-mini-instruct | Microsoft | `https://huggingface.co/microsoft/Phi-4-mini-instruct` | trained Nov-Dec 2024; release 2025-02 | Not downloaded |
| SmolLM2-1.7B-Instruct | Hugging Face | `https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct` | base `HuggingFaceTB/SmolLM2-1.7B`; paper 2025-02 | Not downloaded |

Only the installed `qwen2.5:1.5b` has a recorded local digest in this step.
The other candidates were not downloaded, so no artifact digest, signature, or
checksum exists for them in this repo. Record source, revision, license text,
file hash, and date for any candidate before use. Do not rely on a moving tag.

## 9. Excluded candidates and out-of-scope models

- **Qwen2.5-3B-Instruct** — excluded. License metadata is `qwen-research`
  (Qwen Research License Agreement). It permits non-commercial research or
  evaluation only and requires a license from Alibaba Cloud for commercial
  use. It is not used for product serving or product data generation.
- **Hosted API models** (OpenAI, Anthropic, Google Gemini API, and other
  third-party inference or agent APIs) — excluded by the project hard rule.
  No hosted AI inference or agent API is introduced.
- **Large 2026 Qwen3.5/Qwen3.6/Qwen3.8 and Gemma 4 12B+ variants** — outside
  this temporary-development host's practical scope (this host has 17.035 GB
  RAM and no NVIDIA GPU). Some use different licenses (for example, the Qwen
  release notes point to the license file shipped with each model). They were
  not evaluated in this step. Re-evaluate with a measured host and budget if a
  larger serving target is approved.

## 10. Decision and recommendation

Decision: `keep_qwen2_5_1_5b_trial_qwen3_5_2b`.

1. **Keep the current live model** `Qwen2.5-1.5B-Instruct` (Apache-2.0) on
   Ollama `qwen2.5:1.5b` for now. It is installed, its digest is recorded, it
   is licensed for commercial use, and it is already integrated with the
   local adapter and tokenizer. Do not swap the live model in this step.
2. **Keep the planned fine-tune base** `Qwen2.5-7B-Instruct` (Apache-2.0) as
   recorded in `docs/MODEL.md` and `docs/MODEL_STRATEGY.md`. The vendored
   tokenizer decision and tokenizer files are Qwen2.5-based; changing the base
   needs a new tokenizer, compatibility, and data decision. Do not change it
   in this step. The BF16 floor (15.22 GB, 89.3% of host RAM) shows this host
   is not the intended training or BF16 serving target for the 7B base.
3. **Trial `Qwen3.5-2B` next** as the primary temporary development candidate
   (Apache-2.0, 201 languages and dialects with Bengali listed, 262,144 native
   context, 2B language-model parameters, 4.0 GB BF16 / 1.0 GB ideal 4-bit
   weights floor excluding the vision encoder and KV cache). It is the best
   documented Bengali-language and license fit among the newer small models,
   but it has no verified Bengali benchmark score yet, uses a different
   tokenizer/chat template than Qwen2.5, and was not downloaded or measured.
   Before any swap, run a capped local trial: pin the exact revision and
   license, record the file hash, measure CPU memory and speed, add the
   tokenizer/prompt-format support and tests, and compare on a fixed
   Bengali/English/Banglish probe set against `qwen2.5:1.5b`.
4. **Secondary trial candidates:** `Qwen3-1.7B` (Apache-2.0, Bengali listed,
   32,768 context, BnMMLU 36.25%) and `Gemma-4-E2B` (Apache-2.0, 128K context,
   5.1B stored parameters with embeddings, 140+ languages pretrained). The
   `Qwen3-4B` option has the highest recorded BnMMLU score (47.27%) but is
   larger; `Qwen3.5-4B` and `Gemma-4-E4B` are alternatives with larger memory
   floors. `Gemma-3-1B-IT` and `Gemma-3-4B-IT` remain usable only under the
   older Gemma Terms of Use conditions; Gemma 4's Apache-2.0 license is
   simpler.
5. **Do not select** `Llama-3.2-1B-Instruct`, `Llama-3.2-3B-Instruct`,
   `Phi-4-mini-instruct`, or `SmolLM2-1.7B-Instruct` as a Bengali-first
   temporary foundation: Bengali is not an officially supported/listed
   language for them, and the license conditions of Llama 3.2 add attribution
   and threshold obligations.
6. **Tighten model fallbacks later:** the current Ollama preference map lists
   older Qwen2 and Hermes 3 fallbacks. A later step should limit temporary
   serving to evaluated, license-cleared Bengali-capable candidates.

This is a recommendation for the next trial, not authorization to download,
train, spend money, or swap the live model. No model, tokenizer, adapter,
provider map, or chat route changed in this step.

## 11. Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| MF-01 | Borrowed weights are reported explicitly and never called original RIKE-AI weights. | `npm run test:model-feasibility`, `npm run check:model-feasibility` | Manifest marks every candidate and the live model `weights_origin: "borrowed"` and `original_rike_ai_weights: false`; doc has a Borrowed weights section with the explicit statement. |
| MF-02 | Candidate licenses are recorded with exact names, commercial restrictions, and redistribution conditions. | Tests and check script on `data/model_feasibility.json` | Every candidate references a known license; Apache-2.0, Gemma Terms of Use, Llama 3.2 Community License, MIT, and Qwen Research records include conditions and notes; no candidate uses a non-commercial license. |
| MF-03 | Non-commercial candidates are excluded from product use. | Tests and check script | `Qwen2.5-3B-Instruct` appears in excluded with the Qwen Research License and non-commercial reason. |
| MF-04 | Hardware needs are computed transparently and compared with measured host facts. | `npm run test:model-feasibility` | BF16 and ideal 4-bit floors equal parameter count times bytes per parameter; host facts (6 CPU, 17,034,575,872 bytes RAM, no GPU) match recorded measurements; floors are labeled as excluding KV cache, activations, and encoders. |
| MF-05 | Context limits come from publisher sources. | Document and manifest review | Each candidate records native and extended context with a source key; app serving context stays 4,096. |
| MF-06 | Language performance evidence is sourced and bounded. | Tests and check script | BnMMLU scores match the cited ACL paper Table 9 values; BanglaMMLU blog values are marked third-party; candidates without verified scores have null and an explicit note; no invented score exists. |
| MF-07 | Bengali-first support drives the recommendation. | Tests and check script | Recommended candidates do not have explicit non-Bengali support; Llama 3.2, Phi-4-mini, and SmolLM2 are marked not recommended; Qwen3.5 candidates record Bengali support and Apache-2.0. |
| MF-08 | The decision is recorded and no model or application behavior changes in this step. | Manifest, doc, and source review | Decision `keep_qwen2_5_1_5b_trial_qwen3_5_2b` appears in both manifest and doc; `model_downloaded`, `model_swapped`, `inference_run`, and `planned_base_changed_in_this_step` are false; model path files have no hosted provider references. |
| MF-09 | Documentation contains provenance, cost/resource record, limitations, security/privacy, and next-prompt readiness. | `npm run check:model-feasibility`, tests | All required sections and candidate IDs exist; source URLs are https; manifest records checked_on date. |
| MF-10 | Existing verified functionality still passes regression tests. | `npm run test:adapter`, `npm run test:backend`, `npm run test:model-strategy`, `npm run test:phase1`, `npm run lint`, `npm run typecheck`, targeted Prettier, `npm run build` | All listed commands exit 0. |

## 12. Recorded checks

Recorded after the files were written on 2026-12-28. Outcomes are filled from
the command output; no result is predicted.

| Command | Outcome |
| --- | --- |
| `npm run check:model-feasibility` | Pass, exit 0: `Model feasibility check passed: 14 candidates, 1 excluded, 5 licenses, 24 sources, decision keep_qwen2_5_1_5b_trial_qwen3_5_2b.` |
| `npm run test:model-feasibility` | Pass, exit 0: 7 tests, 7 pass, 0 fail. |
| `npm run test:adapter` | Pass, exit 0: 12 tests, 12 pass, 0 fail. |
| `npm run test:backend` | Pass, exit 0: 15 tests, 15 pass, 0 fail. |
| `npm run test:model-strategy` | Pass, exit 0: 2 tests, 2 pass, 0 fail. |
| `npm run test:phase1` | Pass, exit 0: all Python and Node test groups printed `OK` (for example `Ran 6 tests ... OK`, `Ran 10 tests ... OK`). |
| `npm run lint` | Pass, exit 0 (no lint output). |
| `npm run typecheck` | Pass, exit 0 (no type errors). |
| `npx prettier --check scripts/check-model-feasibility.mjs tests/model-feasibility.test.mjs package.json .github/workflows/ci.yml README.md` | Pass, exit 0: `All matched files use Prettier code style!` |
| `npm run build` | Pass, exit 0: `Compiled successfully`; 28 static pages generated; 32 app routes listed. |

Read-only local evidence gathered in this step:

- `GET http://127.0.0.1:11434/api/tags` returned 5 installed models; the live
  record is in section 2.
- Host check reported platform `Windows-10-10.0.19045-SP0`, 6 CPU cores,
  17,034,575,872 bytes RAM. `docs/PREFERENCE_DATA.md` records CUDA false.
- No chat, completion, embedding, or other model inference call was made in
  this step. No model was pulled or downloaded.

## 13. Cost and resource record

- Paid services used: none. No paid service was used. Cost: 0.
- Cloud GPU, Colab, or rented hardware: not used.
- Model downloads or pulls: none. New model files: none. New npm or Python
  packages: none.
- Hosted AI API calls: 0. Local model inference calls in this step: 0.
- Network use: public documentation pages listed in
  `data/model_feasibility.json` were read on 2026-12-28. No user data was sent.
- Local compute used: a read-only local `/api/tags` request, local host checks,
  Node test runs, check script, ESLint, TypeScript, Prettier, and one
  production build.
- No price, availability, latency, throughput, or duration estimate is made
  for any candidate or serving plan. Test/build durations in command output
  are local observations only.
- Whole-step wall-clock time was not measured. No duration is claimed.

## 14. Known limitations

- No candidate was downloaded or run. Hardware floors are arithmetic and
  exclude KV cache, activations, runtime workspaces, quantization overhead, and
  multimodal encoders. Actual CPU memory and speed are unmeasured for every
  candidate, including the installed model under new prompts.
- No legal advice is given. Licenses were read on 2026-12-28; terms can change
  (Gemma changed license terms with Gemma 4 in 2026). Exact license text and
  artifact revision must be re-checked and archived at acquisition time.
- Only `qwen2.5:1.5b` has a recorded digest. No digest, signature, or checksum
  exists yet for the planned base or any trial candidate.
- Bengali benchmark coverage is incomplete: Qwen3.5-2B/4B, Gemma 4 E2B/E4B,
  Qwen2.5-7B, Phi-4-mini, and SmolLM2-1.7B have no verified per-checkpoint
  Bengali score in the checked sources. Published scores use other hardware
  and precision; they do not measure this app's quantized local replies.
- BanglaMMLU values come from a third-party Hugging Face blog, not a
  peer-reviewed evaluation. BnMMLU and BanglaMMLU are different benchmarks.
- Publisher language claims are not quality measurements. Qwen2.5 cards do not
  name Bengali in the extracted text even though Bengali benchmarks exist.
- The current tokenizer, prompt format, and adapter metadata are Qwen2.5-specific.
  Swapping to Qwen3/Qwen3.5/Gemma/Llama needs tokenizer and adapter work plus a
  new tokenizer decision; this spike does not authorize that swap.
- The project folder is not a Git repository, so the updated CI workflow has
  not run on GitHub. The full-repo format check may include files outside this
  step; only the changed files are checked here.
- Larger 2026 models (Qwen3.6/Qwen3.8, larger Gemma 4 and Qwen3.5 sizes) were
  not evaluated. The installed `hermes3:latest`, `qwen2:1.5b`, `qwen2:0.5b`,
  and `moondream:latest` Ollama models were not evaluated here.

## 15. Security and privacy implications

- No hosted AI inference or agent API is added. The chat path stays on the
  loopback Ollama adapter. No AI provider key or endpoint exists in the model
  adapter, provider, gateway, or chat route.
- Borrowed weights are a supply-chain dependency. Download only from the
  publisher's repository, pin a revision, record the file hash/digest and
  license text, verify before load, and keep a rollback copy. Do not accept a
  third-party re-upload as a substitute for the publisher's artifact.
- License notices and modification notices must follow the chosen license
  before distributing any weights, adapter, or merged model. Keep the Notice
  file and attribution text with redistributed artifacts.
- Model prompts are user content. No prompt or user data was sent to any
  external page, service, or model in this step. Web research read public
  publisher pages only.
- Local Ollama has no authentication; keep it on loopback and restrict host
  access as recorded in `docs/THREAT_MODEL.md`. Tighten the model fallback map
  later so a missing Bengali-capable model cannot silently resolve to an
  unevaluated installed model.
- Model cards describe training data at a high level only. Training-data
  provenance, consent, and memorization risk for these borrowed weights were
  not independently audited in this step.

## 16. Next-prompt readiness

The license, provenance, hardware, context, language-evidence, and exclusion
records are ready for a later controlled trial. Before any live swap or
adaptation decision:

1. Pin one trial candidate (`Qwen3.5-2B` is the recommended first trial) with
   exact revision, file digest, license text, and download date.
2. Run a capped local trial: measure CPU memory and generation/cancellation
   behavior, then evaluate a fixed Bengali/English/Banglish probe set against
   the current `qwen2.5:1.5b` baseline.
3. Add tokenizer, chat-template, and adapter metadata support for the new
   tokenizer and prompt format; keep the local-only guard and existing tests.
4. Keep `Qwen2.5-7B-Instruct` as the planned fine-tune base unless a separate
   approved decision updates the tokenizer/data plan. Do not call any borrowed
   base, adapter, or derivative original RIKE-AI weights.
5. Run the same checks for any later candidate, including license re-check,
   Bengali evidence, memory floors, and model fallback restrictions.
