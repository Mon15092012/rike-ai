"""QLoRA fine-tune for RIKE-AI on a Colab T4.

Base model: Qwen/Qwen2.5-7B-Instruct (Apache 2.0).
RIKE-AI did not train this model from scratch.
"""

from __future__ import annotations

import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

DATA_CANDIDATES = [
    Path("/content/rike-ai/data"),
    Path("/content/drive/MyDrive/rike-ai/data"),
    Path("/content"),
]
DATA_DIR = next(
    (
        path
        for path in DATA_CANDIDATES
        if (path / "train.jsonl").exists() and (path / "validation.jsonl").exists()
    ),
    DATA_CANDIDATES[0],
)
CKPT_DIR = Path("/content/rike-ai/checkpoints")
ADAPTER_DIR = Path("/content/rike-ai/adapter")
PREV_ADAPTER = Path("/content/rike-ai/adapter-previous")
LOG_PATH = Path("/content/rike-ai/train.log")

BASE_MODEL = "Qwen/Qwen2.5-7B-Instruct"
MAX_SEQ = 1024
EPOCHS = 1
BATCH = 1
GRAD_ACCUM = 8
LR = 2e-4


def log(message: str) -> None:
    line = f"{datetime.now(timezone.utc).isoformat()} {message}"
    print(line, flush=True)
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with LOG_PATH.open("a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def install_deps() -> None:
    packages = [
        "transformers==4.51.3",
        "datasets==3.5.0",
        "peft==0.15.2",
        "bitsandbytes==0.51.0",
        "accelerate==1.6.0",
        "trl==0.16.1",
    ]
    log("Installing training packages")
    subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", *packages])


def main() -> None:
    CKPT_DIR.mkdir(parents=True, exist_ok=True)
    ADAPTER_DIR.mkdir(parents=True, exist_ok=True)

    train_file = DATA_DIR / "train.jsonl"
    val_file = DATA_DIR / "validation.jsonl"
    if not train_file.exists() or not val_file.exists():
        raise SystemExit(f"Missing training files in {DATA_DIR}")

    log(f"train bytes={train_file.stat().st_size}")
    log(f"validation bytes={val_file.stat().st_size}")

    install_deps()

    import torch
    from datasets import load_dataset
    from peft import LoraConfig, PeftModel, get_peft_model, prepare_model_for_kbit_training
    from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig, TrainingArguments
    from trl import SFTTrainer

    if not torch.cuda.is_available():
        raise SystemExit("CUDA GPU is required")
    log(f"gpu={torch.cuda.get_device_name(0)}")

    dataset = load_dataset(
        "json",
        data_files={"train": str(train_file), "validation": str(val_file)},
    )
    log(f"dataset={dataset}")

    bnb = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_compute_dtype=torch.float16,
        bnb_4bit_use_double_quant=True,
    )

    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL, use_fast=True)
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token
    tokenizer.padding_side = "right"

    model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL,
        quantization_config=bnb,
        device_map="auto",
        trust_remote_code=True,
    )
    model = prepare_model_for_kbit_training(model)

    lora = LoraConfig(
        r=16,
        lora_alpha=32,
        lora_dropout=0.05,
        bias="none",
        task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    )

    if PREV_ADAPTER.exists() and any(PREV_ADAPTER.iterdir()):
        log(f"Continuing from previous adapter: {PREV_ADAPTER}")
        model = PeftModel.from_pretrained(model, str(PREV_ADAPTER), is_trainable=True)
    else:
        model = get_peft_model(model, lora)

    model.print_trainable_parameters()

    def to_text(example):
        text = tokenizer.apply_chat_template(
            example["messages"],
            tokenize=False,
            add_generation_prompt=False,
        )
        return {"text": text}

    train_ds = dataset["train"].map(to_text, remove_columns=dataset["train"].column_names)
    val_ds = dataset["validation"].map(to_text, remove_columns=dataset["validation"].column_names)

    resume = None
    ckpts = sorted(CKPT_DIR.glob("checkpoint-*"), key=lambda path: int(path.name.split("-")[-1]))
    if ckpts:
        resume = str(ckpts[-1])
        log(f"Resuming from {resume}")

    # Keep validation cheap so a free T4 session can spend time on training.
    eval_cap = min(200, len(val_ds))
    eval_ds = val_ds.select(range(eval_cap))

    args = TrainingArguments(
        output_dir=str(CKPT_DIR),
        num_train_epochs=EPOCHS,
        per_device_train_batch_size=BATCH,
        per_device_eval_batch_size=1,
        gradient_accumulation_steps=GRAD_ACCUM,
        learning_rate=LR,
        logging_steps=10,
        save_steps=50,
        eval_strategy="steps",
        eval_steps=200,
        save_total_limit=2,
        fp16=True,
        report_to=[],
        warmup_ratio=0.03,
        lr_scheduler_type="cosine",
        gradient_checkpointing=True,
        max_grad_norm=0.3,
    )

    trainer_kwargs = {
        "model": model,
        "args": args,
        "train_dataset": train_ds,
        "eval_dataset": eval_ds,
        "processing_class": tokenizer,
    }
    try:
        trainer = SFTTrainer(**trainer_kwargs, max_seq_length=MAX_SEQ)
    except TypeError:
        trainer = SFTTrainer(**trainer_kwargs)

    log("Starting QLoRA training")
    trainer.train(resume_from_checkpoint=resume)
    trainer.save_model(str(ADAPTER_DIR))
    tokenizer.save_pretrained(str(ADAPTER_DIR))
    log(f"Saved adapter to {ADAPTER_DIR}")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    export_dir = Path("/content/rike-ai") / f"adapter-{stamp}"
    trainer.save_model(str(export_dir))
    tokenizer.save_pretrained(str(export_dir))
    log(f"Exported {export_dir}")


if __name__ == "__main__":
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
    main()
