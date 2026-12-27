# Compute and budget assessment

**Scope.** This assessment plans rented cloud accelerators by default for
Prompts 92–98. It does not assume owned GPUs, reserve capacity, or start a job.
The recommended model path remains open-weight adaptation from
`docs/MODEL_STRATEGY.md`; random-init training is kept separate. Price snapshots
are USD and were checked on 2026-12-27 UTC. They can change.

## Planning assumptions and inputs

- Model classes are nominal 1.5B, 7B, 14B, 32B, and 70B parameters. Scale the
  estimates by actual parameter count after pinning a model; the Qwen2.5-7B
  Instruct card reports 7.61B parameters.
- Weight floors: BF16/FP16 = 2 bytes/parameter; ideal 4-bit = 0.5
  bytes/parameter. Quantization scales, embeddings, runtime buffers, and KV
  cache are omitted from the 4-bit floor.
- Dense full-training state floor = 16 bytes/parameter (BF16/FP16 weights and
  gradients, FP32 master weights, and two FP32 Adam moments). This excludes
  activations, temporary workspaces, fragmentation, and communication buffers.
- Full-training GPU count is the next power of two above
  `ceil(state bytes / (80 GB × 0.75))`. The 25% unused VRAM is a planning margin,
  not a measured peak. It assumes state sharding; ordinary replicated DDP
  requires each GPU to hold the full state and is not represented by this
  count.
- For dense compute estimates only, use the `6 × parameters × tokens` FLOP
  approximation, H100 SXM FP16 peak of 1,513 TFLOP/s as listed by Runpod, a
  30–45% sustained-compute scenario, and 15% GPU-hour overhead for checkpoint,
  validation, data staging, and retries. These are explicit modeling
  assumptions, not measured RIKE-AI utilization. Multi-node communication,
  compilation, and provider queue delay can increase them. The formula is not
  used as a QLoRA throughput prediction.
- There is no launch in this assessment. `data/compute_budget_inputs.json`
  stores the dated public price inputs and project measurements; the new test
  checks the arithmetic without downloading a model or starting a GPU job.

## Memory and accelerator sizing

All memory columns are nominal decimal GB. Full-training counts use rented
80-GB H100s with sharded optimizer states and the margin above. They are
capacity-planning starting points, not validated placements.

| Nominal size | BF16 weights floor | 4-bit weights floor | Full train state floor | H100 80-GB full-train starting count | 3 full checkpoint copies floor |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1.5B | 3 GB | 0.75 GB | 24 GB | 1 | 72 GB |
| 7B | 14 GB | 3.5 GB | 112 GB | 2 | 336 GB |
| 14B | 28 GB | 7 GB | 224 GB | 4 | 672 GB |
| 32B | 64 GB | 16 GB | 512 GB | 16 | 1,536 GB |
| 70B | 140 GB | 35 GB | 1,120 GB | 32 | 3,360 GB |

Three full checkpoint copies means two retained checkpoints plus one
in-progress save. It is a conservative disk floor derived from the same
16-byte state assumption; it excludes the base model, tokenizer, datasets,
logs, exports, replicas, and file-system overhead. For LoRA/QLoRA the adapter
and optimizer checkpoint size depends on trainable parameter count and library
format, which has not been measured for this project. Do not budget a 4-bit
weight file as a full resumable training checkpoint.

QLoRA pilot candidates at sequence length 1,024 and micro-batch 1 are one
24-GB GPU for 1.5B/7B, one 48-GB GPU for 14B, one 80-GB GPU for 32B, and two
80-GB GPUs for 70B. These are conservative first-fit candidates based on the
quantized weight floor, not guaranteed fits: activations, attention workspace,
adapter state, runtime version, and device-map behavior must be measured in a
capped pilot. The repository's 7B QLoRA notebook has gradient checkpointing,
but no production GPU run has validated its memory or speed.

Weight-only inference floors at BF16 are 3/14/28/64/140 GB across the table;
at ideal 4-bit they are 0.75/3.5/7/16/35 GB. On 80-GB GPUs the weight-only
placement floor is one GPU through 32B and two GPUs for 70B BF16; ideal 4-bit
weights fit one 80-GB GPU for all five sizes. This is not an inference serving
recommendation: context, concurrent sequences, KV cache, quantization overhead,
latency target, and utilization have not been measured. The current local app
is `qwen2.5:1.5b` with a measured 4,096-token serving context; that does not
benchmark any rented GPU.

## Compute, stage cost, and utilization

Dense FLOPs and H100 GPU-hours below are modeled per **1 billion training
tokens**. The GPU-hour range uses the 30–45% sustained-compute assumptions and
15% overhead above. It does not invent a token target or wall-clock runtime.
For the 32B and 70B rows, the price estimate uses the published Runpod H100
cluster rate; smaller rows use its H100 SXM pod rate.

| Nominal size | Dense FLOPs per 1B tokens | Modeled H100 GPU-hours / 1B tokens | Runpod H100 compute cost / 1B tokens |
| ---: | ---: | ---: | ---: |
| 1.5B | 9 EFLOP | 4.22–6.33 | $18.54–$27.81 |
| 7B | 42 EFLOP | 19.71–29.56 | $86.51–$129.76 |
| 14B | 84 EFLOP | 39.41–59.12 | $173.02–$259.52 |
| 32B | 192 EFLOP | 90.08–135.13 | $474.74–$712.11 |
| 70B | 420 EFLOP | 197.06–295.59 | $1,038.49–$1,557.74 |

These are scenario calculations, not test results. They estimate dense
pretraining, continued pretraining, or full-parameter SFT at a fixed token
count. For scratch pretraining, the total training token target is unset and
the project's current corpus is not a foundation-scale corpus, so total cost
cannot be calculated. For continued pretraining, multiply the per-billion
figure by the approved token target. For full-parameter SFT, the pipeline
records 30,766,043 packed training tokens; applying the formula to that amount
would give only a **dense-compute equivalent**, not a QLoRA estimate or a
measured run. QLoRA's memory and throughput need a pilot.

Cloud charges accrue for provisioned GPU time, not useful FLOPs. Use actual
GPU-utilization, step-time, checkpoint, and data-loader telemetry to replace
the modeling band. A job held open while loading, evaluating, checkpointing, or
idle is still billed. Set autosuspend/termination, a hard GPU-hour budget, and
provider spending alerts before a run. For the first project pilot, a proposed
**40 GPU-hour cap** is a budget guard, not an expected completion time or
guarantee; at one Runpod A100 80-GB PCIe this is $83.60 compute, and at one
Runpod H100 80-GB PCIe it is $115.60, before storage/tax/transfer. An 8 GPU-hour
smoke cap costs $16.72 or $23.12 at those rates. Each is an illustrative cap
that still needs explicit approval; no job was launched.

## Public cloud rates and availability

| Provider/catalog item | Listed GPU memory | Public rate in checked snapshot | Availability and notes |
| --- | ---: | ---: | --- |
| Runpod Secure A100 PCIe | 80 GB | $2.09/GPU-hour | Provider says availability varies by region; actual live slot not checked in a signed-in console. |
| Runpod Secure H100 PCIe | 80 GB | $2.89/GPU-hour | Region-dependent live capacity; not reserved. |
| Runpod Secure H100 SXM | 80 GB | $4.39/GPU-hour | Pod catalog rate; multi-GPU cluster rate below is different. |
| Runpod H100 SXM Cluster | 80 GB | $5.27/GPU-hour | Page lists no-commitment clusters and up to 64 GPUs; no account-level capacity check was performed. |
| Lambda HGX H100 | 80 GB | $4.59/GPU-hour | Page lists 1/2/4/8-GPU instance sizes; live quota/region capacity not verified. |
| AWS EC2 Capacity Block p5.48xlarge | 8 × 80 GB H100 | $47.757/instance-hour ($5.970/GPU-hour) | Public page lists regions/rate; reservation inventory and account quota were not checked. This is a capacity-block quote, not a general spot/on-demand quote. |

Prices exclude tax and may exclude storage, egress, support, or extra CPU/RAM
charges depending on provider/product. The AWS figure is a whole-instance
Capacity Block price. The Runpod page lists A100/H100 price and region-varying
availability; public catalog presence does not establish a slot at launch.
Lambda advertises no egress fees on its instance page, but that does not cover
other providers or every transfer path. Current provider values are in the
input JSON and should be refreshed before any approval. Sources: [Runpod
pricing](https://www.runpod.io/pricing), [Runpod A100 price and availability](https://www.runpod.io/gpu-models/a100),
[Runpod H100 price and availability](https://www.runpod.io/gpu-models/h100),
[Lambda instance pricing](https://lambda.com/instances), [AWS Capacity Block
pricing](https://aws.amazon.com/ec2/capacityblocks/pricing/), and [AWS
accelerated instance specs](https://aws.amazon.com/ec2/instance-types/accelerated-computing/).

### Arithmetic examples

- A single 80-GB A100 or H100 billed for one GPU-hour is $2.09 or $2.89 on the
  cited Runpod PCIe catalog. Eight H100 GPU-hours on an 8-GPU AWS p5 instance
  are one instance-hour: $47.757. This is arithmetic on published rates, not a
  runtime estimate.
- An always-on single L4 Pod at the listed $0.69/GPU-hour would be
  `730 × $0.69 = $503.70` per reference 730-hour month for one worker. A100
  80-GB PCIe is `$1,525.70`; H100 PCIe is `$2,109.70`. These are simple
  provisioned-time baselines before storage, egress, tax, replicas, and
  utilization/availability needs. They do not predict capacity or token cost.
- At the listed Runpod standard network-storage rate of $0.09/GB-month, the
  full-checkpoint floors above cost $6.48/$30.24/$60.48/$138.24/$302.40 per
  month for 1.5B/7B/14B/32B/70B respectively. This omits base weights and all
  non-checkpoint storage.

## Storage, network, and power

The repository measures 109,255,163 bytes for train JSONL, 12,066,509 bytes
for validation, and 12,168,046 bytes for held-out evaluation: 133,489,718
bytes total, before tokenizer, model, checkpoint, log, and backup copies. A
single-node pilot can stage these files once; multi-node runs should use a
private shared volume or verified encrypted transfer and avoid re-uploading
personal data. The assessment does not estimate egress charges without a
provider/region and artifact transfer plan.

For network sizing, AWS lists p5.4xlarge as one H100 with 100-Gbps EFA and
p5.48xlarge as eight H100s with 3,200-Gbps EFAv2 and 900-GB/s intra-node
NVSwitch. The model's all-reduce volume and actual throughput are not measured.
Prefer a single-node pilot; use multi-node pricing only after measured scaling
efficiency demonstrates a need.

Cloud power is included in the rental rate and no provider-side wattage was
quoted. For on-prem comparison, NVIDIA lists A100 80-GB PCIe at 300 W and SXM
at 400 W; H100 PCIe is configurable around 350 W and H100 SXM up to 700 W.
Those are GPU board limits, not whole-server draw. Calculate on-prem energy as
`(GPU watts + measured host watts) / 1,000 × run hours × PUE × local $/kWh`.
Hardware purchase, host, rack, cooling, maintenance, and electricity quotes or
tariffs are not in the repository, so an on-prem dollar TCO is **not
estimable** here. No owned-GPU plan is assumed. Board-power references:
[NVIDIA A100 specifications](https://www.nvidia.com/en-us/data-center/a100/)
and [NVIDIA H100 data sheet](https://resources.nvidia.com/en-us-gpu-resources/h100-datasheet-24306?download=1).

## Engineering-time estimate

No defensible person-hour estimate is available: no cloud pilot or comparable
project time log exists, and model/data/legal scope is not frozen. Budget the
work as separate owner-tracked packages: environment and access hardening;
model/data manifest and transfer; pilot setup; training and recovery; fixed
evaluation; serving integration; security/operations; and release/rollback.
Record person-hours per role during the capped pilot, including setup and
failure recovery. This step creates no schedule estimate.

## Pre-stated acceptance criteria

| ID | Criterion | Method | Pass condition |
| --- | --- | --- | --- |
| CBA-01 | Memory and accelerator figures are reproducible. | `npm.cmd run test:compute-budget` recomputes parameter/state/checkpoint formulas from the input JSON. | All five model rows match the documented formula; counts include the stated 25% reserve and power-of-two placement rule. |
| CBA-02 | Public cloud prices are sourced and dated. | Review the input JSON and cited provider pages. | Every used hourly/storage rate has a source URL and checked date; unknown live capacity is labeled unknown. |
| CBA-03 | Budget is an explicit guard, not a claimed run result. | Check cap arithmetic and side effects. | Tests compute 8/40 GPU-hour cap arithmetic; no model download, GPU allocation, inference, or training call is made. |
| CBA-04 | No unsupported duration, utilization measurement, on-prem TCO, or performance result is claimed. | Review assumptions and result language. | Utilization is labeled a scenario; no wall-clock training duration or unquoted on-prem price is asserted. |

## Cost/resource and security record

- This documentation/test step ran no training, inference, model download, or
  cloud provisioning. No GPU rental charge was incurred.
- New dependencies: none. Proposed 8 and 40 GPU-hour caps require approval
  before use; provider charges and storage are separate.
- Training data includes licensed and user-written material. Use encrypted
  private transfer/storage, least-privilege credentials, short-lived keys,
  budget alerts, auto-shutdown, checkpoint access controls, and redacted logs.
  Do not put secrets or raw user prompts in provider logs. Confirm region and
  data residency before uploading. No third-party AI inference/agent API is
  introduced; use rented infrastructure only to run RIKE-AI-controlled model
  artifacts behind its internal interface.

## End-of-prompt report

- Files changed: `data/compute_budget_inputs.json`,
  `docs/COMPUTE_BUDGET_ASSESSMENT.md`, `tests/compute-budget.test.mjs`, and
  `package.json`.
- Behavior delivered: auditable memory, GPU-count, checkpoint, storage, dense
  compute, provider-price, always-on inference, power, budget-cap, and
  operational planning formulas; provider prices and availability caveats
  verified from public pages.
- Verification: `npm.cmd run test:compute-budget` passed 4/4;
  `npm.cmd run check:dataset-governance` passed (24 sources, 10 used, 13
  excluded); `npm.cmd run test:tokenizer` passed 6/6; `npm.cmd run typecheck`,
  `npm.cmd run lint`, and targeted `npx.cmd prettier --check` passed.
- Known limitations: public catalog rates are time-sensitive; live capacity,
  quotas, actual QLoRA fit/throughput, inference capacity, egress, on-prem
  hardware/energy prices, and engineering hours remain unverified or unknown.
- Next-prompt readiness: set a spend ceiling, choose region/provider, verify
  live capacity and data residency, approve a capped smoke run, and measure
  utilization/checkpoint/recovery before refreshing the budget. No expensive
  job is authorized by this assessment.
