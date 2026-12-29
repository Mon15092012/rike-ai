# Continued pretraining path

## Pre-stated criteria

| ID | Criterion | Evidence |
| --- | --- | --- |
| CPT-01 | The workflow is labeled continued pretraining and cannot claim random initialization. | Validator/tests |
| CPT-02 | A base ID, immutable revision, weights checksum, and exact local license file are required. | Validator/tests |
| CPT-03 | License, data privacy/rights, and resource approval gates fail closed. | Validator/tests |
| CPT-04 | Data manifest must be pipeline-ready, leakage-free, and hash-pinned. | Validator/tests |
| CPT-05 | Tokenizer path and checksum are verified before a run. | Validator/tests |
| CPT-06 | Lineage output records base, license, data, tokenizer, optimizer, and sequence configuration. | Validator/tests |
| CPT-07 | Default plan does not start training or fetch model files. | CLI behavior |
| CPT-08 | No hosted inference or third-party AI agent API is used. | Tests and report |

## Workflow boundary

`training/continued_pretraining.py` validates the gates for a future local
trainer. It does not implement model loading or optimization and does not
download weights. A future runner must call `verify_plan` before loading the
base, then persist the returned lineage alongside every checkpoint using the
checkpoint store. Every output must keep `training_mode=continued_pretraining`
and `trained_from_scratch=false`.

The checked-in plan in `training/continued_pretraining_config.json` names the
project's planned Qwen2.5-7B-Instruct candidate but intentionally contains
pending/placeholder revision, base-weight checksum, license, data review, and
resource approval fields. Therefore it fails closed. The exact base revision,
license/notice file, and weights checksum must be supplied from a locally
obtained and reviewed artifact. Data and tokenizer hashes are pinned in the
plan, and the validator checks the current data manifest and tokenizer file.

Data policy: train only from the train split, use validation for monitoring,
never use test for optimization, and require a leakage-free pipeline manifest.
The current dataset inventory still has legal and PII review caveats. Those
must be resolved for the intended sources before changing their approval gate
to `approved`.

## Reproduction and cost/resource record

```powershell
npm run test:continued-pretraining
npm run validate:continued-pretraining
```

The test command uses local fixtures. The CLI validation command is expected to
reject the checked-in pending plan before a training job starts. No model
download, GPU job, hosted inference, or third-party agent API is used. No
cloud price, duration, or availability is claimed. A real resource plan and
approval are required before training.

## Security and privacy

Pinning and hashing identify the artifact and detect accidental mismatch; they
do not prove publisher authenticity. Verify downloaded base weights and license
through a trusted acquisition path. Restrict local base and checkpoint
directories. Continued-training checkpoints can retain upstream and training
data content. Apply source deletion, access control, backup retention, and
encryption policies to every copy. The current validator does not encrypt data
or implement OS ACLs.

## Recorded result and limits

The default plan is intentionally not runnable: base revision/checksum and
approval gates remain pending. Fixture tests validate successful and rejected
plans, including lineage. No continued-pretraining run or quality measurement
was performed. This is a gated workflow contract, not a trainer. Exact
commands/outcomes are recorded in the end-of-prompt report.
