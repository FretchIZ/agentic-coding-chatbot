"""Track B — Step 5: 4-bit QLoRA fine-tuning setup with checkpointing and early stopping."""

from __future__ import annotations

import torch
from transformers import (
    AutoModelForSequenceClassification,
    BitsAndBytesConfig,
    EarlyStoppingCallback,
    Trainer,
    TrainingArguments,
)
from peft import LoraConfig, TaskType, get_peft_model, prepare_model_for_kbit_training


def build_qlora_classifier(
    base_model_id: str,
    num_labels: int,
    lora_r: int = 16,
    lora_alpha: int = 32,
    lora_dropout: float = 0.05,
    target_modules: tuple[str, ...] = ("query", "key", "value"),
):
    """Load an open-license base model in 4-bit NF4 and attach LoRA adapters."""
    bnb_config = BitsAndBytesConfig(
        load_in_4bit=True,
        bnb_4bit_quant_type="nf4",
        bnb_4bit_use_double_quant=True,
        bnb_4bit_compute_dtype=torch.float16,
    )

    model = AutoModelForSequenceClassification.from_pretrained(
        base_model_id,
        num_labels=num_labels,
        quantization_config=bnb_config,
        device_map="auto",
    )
    model.gradient_checkpointing_enable()
    model = prepare_model_for_kbit_training(model)

    lora_config = LoraConfig(
        task_type=TaskType.SEQ_CLS,
        r=lora_r,
        lora_alpha=lora_alpha,
        lora_dropout=lora_dropout,
        target_modules=list(target_modules),
        bias="none",
    )
    peft_model = get_peft_model(model, lora_config)
    peft_model.print_trainable_parameters()
    return peft_model


def build_training_args(output_dir: str = "lora_checkpoints") -> TrainingArguments:
    """Memory-safe training arguments for a ~15 GB GPU with early stopping."""
    return TrainingArguments(
        output_dir=output_dir,
        per_device_train_batch_size=2,
        per_device_eval_batch_size=4,
        gradient_accumulation_steps=16,  # effective batch size = 32
        learning_rate=2e-4,
        num_train_epochs=5,
        warmup_ratio=0.1,
        lr_scheduler_type="cosine",
        fp16=torch.cuda.is_available(),
        eval_strategy="epoch",
        save_strategy="epoch",
        save_total_limit=2,
        load_best_model_at_end=True,
        metric_for_best_model="eval_loss",
        greater_is_better=False,
        logging_steps=20,
        report_to="none",
    )


def run_lora_training(model, train_dataset, eval_dataset, compute_metrics=None, output_dir="lora_checkpoints"):
    args = build_training_args(output_dir=output_dir)
    trainer = Trainer(
        model=model,
        args=args,
        train_dataset=train_dataset,
        eval_dataset=eval_dataset,
        compute_metrics=compute_metrics,
        callbacks=[EarlyStoppingCallback(early_stopping_patience=2)],
    )
    trainer.train()
    # Save ONLY lightweight LoRA adapter weights (not the full base model)
    adapter_dir = f"{output_dir}/best_adapter"
    model.save_pretrained(adapter_dir)
    print(f"Saved best LoRA adapter weights to {adapter_dir}")
    return adapter_dir
