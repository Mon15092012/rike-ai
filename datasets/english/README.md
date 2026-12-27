# RIKE-AI English dataset

This folder holds the English-language supervised fine-tuning data for RIKE-AI.

The assistant identity in every sample is: `You are RIKE-AI, an AI assistant, not a human.`

## Status

- Target: 600,000 verified unique samples
- Measured unique valid rows: 10271
- Status: in progress

Do not treat this dataset as complete unless `english_dataset_report.json` shows a measured count of 600000 and `complete` is true.

## Files

- `english_train.jsonl` — accepted training conversations
- `english_dataset_report.json` — measured counts and category coverage
- `english_validation_report.json` — JSON, role, language, duplicate, and code checks
- `pipeline/` — generator, validator, and deduplicator
- `checkpoints/progress.json` — resume state
- `batches/` — per-batch JSONL copies

## Sample format

Each line is one JSON object:

```json
{
  "messages": [
    {"role": "system", "content": "You are RIKE-AI, an AI assistant, not a human."},
    {"role": "user", "content": "USER INPUT"},
    {"role": "assistant", "content": "IDEAL RESPONSE"}
  ],
  "source": "self-generated",
  "language": "English",
  "category": "CATEGORY"
}
```

Multi-turn samples keep alternating `user` and `assistant` messages after the system prompt and always end with `assistant`.

## Generation rules

- Conversations are original and self-generated.
- Mathematics and numeric science answers are computed, not guessed.
- Code samples are executed or syntax-checked before they are kept.
- SQL samples are run in SQLite.
- Live or changing facts are not invented.
- Harmful or illegal requests are refused without operational detail.
- Exact duplicates, repeated user texts, and near-duplicates are rejected.

## How to continue

From this folder's parent repository:

```text
python datasets/english/pipeline/run.py --batch-size 5000 --batches 20
```

The runner resumes from `english_train.jsonl` and `checkpoints/progress.json`.
