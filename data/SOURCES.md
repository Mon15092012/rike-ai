# RIKE-AI training data sources

RIKE-AI is not trained from scratch. Fine-tuning will start from an open-weight base model.
Training answers come only from licensed human-made datasets or from `data/my_examples.csv`.
This repo does not invent answers, and it does not use a third-party AI API to generate training data.

Download date: 2026-12-27.
Raw files live in `data/raw/` and are not committed.
Governance inventory: `data/dataset_inventory.json`.
Acquisition policy: `docs/DATASET_GOVERNANCE.md`.
A source with unclear rights is excluded.

## Used for training

| Source | What it is | Language | License | Human-made? | Local file | How it is used |
| --- | --- | --- | --- | --- | --- | --- |
| [OpenAssistant OASST2](https://huggingface.co/datasets/OpenAssistant/oasst2) | Multi-turn chat trees | bn, en | Apache-2.0 | Yes. `synthetic=false` in the export | `oasst2_all.messages.jsonl.gz` | Rank-0 assistant paths. Deleted, synthetic, and failed-review messages are dropped. About 4% of trees are held out for eval. |
| [Databricks Dolly 15k](https://huggingface.co/datasets/databricks/databricks-dolly-15k) | Instruction / response | en | CC BY-SA 3.0 | Yes | `databricks-dolly-15k.jsonl` | Train pool. Share-alike attribution required. |
| [GSM8K](https://github.com/openai/grade-school-math) | Grade-school math | en | MIT | Yes | `gsm8k_train.jsonl`, `gsm8k_test.jsonl` | Train split trains. Test split is eval only. |
| [MBPP](https://huggingface.co/datasets/google-research-datasets/mbpp) | Python problems and code | en | CC-BY-4.0 | Yes | `mbpp.jsonl` | Task IDs 511-974 train. Task IDs 11-510 eval only. Task IDs 1-10 unused. |
| [TyDi QA GoldP / secondary task](https://huggingface.co/datasets/google-research-datasets/tydiqa) | Native-speaker questions and Wikipedia answer spans | bn, en | Apache-2.0 | Yes. Questions were written in-language, not translated | `tydiqa_secondary_train.parquet`, `tydiqa_secondary_validation.parquet` | Train split trains. Validation split is eval only. |
| [Aya Dataset](https://huggingface.co/datasets/CohereLabs/aya_dataset) | Human instruction / response | bn, en | Apache-2.0 | Yes. Only `original-annotations` are used | `aya_train.parquet` | Bengali and English rows only. About 4% held out for eval. `re-annotations` are excluded because they started from automatically generated text. |
| [BQuAD](https://github.com/arnabx007/BQuAD-A-Bangla-QA-Dataset) | Human Bengali reading comprehension | bn | MIT | Yes. Human annotation, not translation | `bquad.json` | Answerable rows train. About 4% held out for eval. Passages come from Bangla Wikipedia. |
| [BanglaQuAD 1.0](https://github.com/banglaAI/BanglaQuAD-v1.0) | Human Bengali reading comprehension | bn | MIT | Yes. Native-speaker annotation | `banglaquad_train.json`, `banglaquad_test.json` | Train split trains. Test split is eval only. Rows with an empty answer are dropped. No replacement answer is written. |

## Downloaded but not used

| Source | Why it is excluded |
| --- | --- |
| [bangla_cot_dataset](https://github.com/riazsomc/bangla_cot_dataset) | License is CC BY 4.0, but every one of the 22 downloaded records has `drafted_by=claude`. AI-drafted answers are not used. |
| Aya `re-annotations` | Human-edited, but the starting text was automatically generated. |
| Aya Collection | Large Bengali split includes templated and translated rows. Not used. |

## Rejected sources

These were checked and not used because the answers are machine-generated, machine-translated, or non-commercial:

- alpaca-gpt4-bangla
- Bangla-Instruct
- Bangla-Alpaca
- Kakugo
- BongChat
- BanglaRQA (CC BY-NC-SA)
- bengalichat (CC BY-NC)
- squad_bn (machine translated, CC BY-NC-SA)
- IndicQA (test-only split; kept out of training)
- XOR-TyDi (translated questions)

## Gaps

Licensed human Bengali chat data is still smaller than English chat data.
Banglish, typos, and follow-up style that licensed sets do not cover must come from `data/my_examples.csv`.
Measured coverage and the lawful improvement plan are in `docs/BENGALI_CORPUS_ASSESSMENT.md`.
Regional dialect coverage is not claimed.
Do not fill those gaps with invented or model-written answers.
A fine-tune on this file does not guarantee a correct answer to every possible question.

## User file

`data/my_examples.csv` columns: `question,answer`. Encoding: UTF-8.
The build script never changes your answers. If a row looks wrong, it reports the row and leaves the text as you wrote it.

Ready training files:

- `data/train.jsonl`
- `data/validation.jsonl`
