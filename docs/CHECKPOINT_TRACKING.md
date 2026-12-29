# Checkpointing and experiment tracking

## P40 pre-stated acceptance criteria

| ID | Criterion | Evidence |
| --- | --- | --- |
| P40-01 | Checkpoints use experiment IDs and unique immutable artifact names; existing checkpoint data is never overwritten. | Unit test and demo report |
| P40-02 | Every checkpoint records step, UTC creation time, metrics, compatibility metadata, artifact byte length, and SHA-256. | Manifest and tests |
| P40-03 | Restore validates artifact integrity and rejects model, tokenizer, or data compatibility mismatches before deserialization. | Restore tests |
| P40-04 | Restore uses a restricted tensor/primitive loader and round-trips state. | Restore test (`weights_only=True`) |
| P40-05 | Retention keeps the latest N valid checkpoints and reports older candidates without deleting them. | Retention test and report |
| P40-06 | Read-only file attributes prevent accidental writes; documentation states the ACL requirement for access control. | Implementation and security section |
| P40-07 | Measured artifact and manifest bytes are reported with no invented storage price. | Local demo result JSON |
| P40-08 | No hosted AI inference or third-party agent API is introduced. | Test and result JSON |

## Storage format and behavior

`training/checkpoint_store.py` writes an experiment directory containing a
content-addressed state artifact (`step-<step>-<sha-prefix>.pt`) and a JSON
manifest with the same stem. The state payload can include model and optimizer
state dictionaries, scheduler state, RNG state, and any other primitive/tensor
state needed to resume. Metrics and compatibility details are recorded in the
manifest. `save_checkpoint` refuses to overwrite an artifact or manifest.

Compatibility is an exact canonical JSON hash over caller-supplied fields.
Training callers should include the full model configuration plus its hash,
tokenizer file hash, dataset/manifest hash, software version, and any relevant
training configuration. Restore checks artifact size/hash, compatibility
hash, experiment/step-derived path, and caller-supplied expected compatibility
before loading. It uses `torch.load(..., weights_only=True)`.

The `retention_plan` defaults to keeping the latest three valid checkpoints per
experiment. It lists older checkpoints as candidates with byte counts and
never deletes them. An operator can review the plan and retain a pinned/best
checkpoint outside the automatic latest-N set. Invalid or checksum-failing
manifests are listed separately.

## Protection and limits

New state and manifest files are written via a temporary file plus atomic
rename and then marked read-only. This protects against accidental replacement
and the store detects artifact corruption or tampering that does not also
replace a trusted manifest. A plain SHA-256 is not an authenticity signature:
an actor with write permission can change both artifact and manifest. For
unauthorized modification protection, place the checkpoint root on a
restricted filesystem/account ACL with separate writer and reader roles, and
store a signed manifest or trusted digest outside that ACL boundary. No
platform-specific ACL mutation or key management is performed by this helper.

`weights_only=True` reduces pickle execution risk during restore. Only restore
artifacts from trusted experiment storage. Checkpoints can contain training
data memorization and optimizer/RNG state; protect them as sensitive data,
restrict access, encrypt storage/backups using the host's approved mechanism,
and apply deletion requests to all retained copies. This helper does not
provide encryption, remote object lock, signatures, cloud replication, or
operator identity management.

## Measured storage record

`data/eval/checkpoint_tracking_results.json` records a synthetic local payload
measurement, restore result, hashes, and actual state/manifest byte counts. The
measured state file was 1,769 bytes and manifest 973 bytes (2,742 bytes total)
for a tiny synthetic checkpoint. The demo removes its temporary test
checkpoint after recording the result. This is not a full model checkpoint
size and is not a monthly storage price.
For real experiments, use measured checkpoint bytes from the manifest and
multiply by retained copy count and actual provider storage pricing only after
provider and region selection; this step invents no price or availability.

## Reproduction and cost/resource record

```powershell
npm run demo:checkpoint-store
npm run check:checkpoint-store
npm run test:checkpoint-store
```

The demonstration uses local CPU serialization of a tiny synthetic state.
There are no new dependencies, network requests, hosted inference calls, or
GPU jobs. No storage price or cloud availability is asserted.

## Verification record

Exact commands and outcomes are recorded in the end-of-prompt report.

| Command | Outcome |
| --- | --- |
| `npm.cmd run demo:checkpoint-store` | Pass; measured 1,769 artifact bytes, 973 manifest bytes, 2,742 total; restore and non-deleting retention plan passed. |
| `npm.cmd run check:checkpoint-store` | Pass. |
| `npm.cmd run test:checkpoint-store` | Pass: 5 tests. |
| `npm.cmd run test:architecture-prototype` | Pass: 5 tests. |
| `npm.cmd run check:pretrain-prototype` | Pass. |
| `npm.cmd run check:training-pipeline` | Pass. |
