"""Track B — Step 6: Evaluate fine-tuned 4-bit QLoRA adapter (macro-F1, fairness, baseline)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import classification_report, confusion_matrix, f1_score

PARENT_DIR = Path(__file__).resolve().parent.parent
if str(PARENT_DIR) not in sys.path:
    sys.path.insert(0, str(PARENT_DIR))

from step7_evaluate import fairness_report, run_baseline


def evaluate_lora_predictions(
    train_ad,
    test_ad,
    y_true: np.ndarray,
    y_pred: np.ndarray,
    label2id: dict[str, int],
    output_metrics_path: str | Path = "eval_metrics_lora.json",
) -> dict:
    """Compute macro-F1, per-class report, confusion matrix, baseline comparison, and fairness gaps."""
    id2label = [k for k, _ in sorted(label2id.items(), key=lambda kv: kv[1])]
    lora_macro_f1 = float(f1_score(y_true, y_pred, average="macro", zero_division=0))

    print("=== LoRA Fine-Tuned Model Per-Class Report ===")
    print(classification_report(y_true, y_pred, target_names=id2label, zero_division=0))

    print("=== Confusion Matrix (rows=True, cols=Pred) ===")
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(id2label))))
    print(pd.DataFrame(cm, index=id2label, columns=id2label))

    _, base_macro_f1 = run_baseline(train_ad, test_ad, label2id)
    print("\n=== Model Comparison (Held-Out Donors) ===")
    print(f"  Logistic Regression Baseline Macro-F1: {base_macro_f1:.4f}")
    print(f"  4-bit QLoRA Adapter Macro-F1:          {lora_macro_f1:.4f}")

    fairness_summary = fairness_report(
        test_ad.obs,
        y_true,
        y_pred,
        group_cols=["sex", "age", "development_stage", "tissue", "donor_id"],
    )
    subgroup_gaps = {
        col: round(max(scores.values()) - min(scores.values()), 4)
        for col, scores in fairness_summary.items()
        if scores
    }

    payload = {
        "held_out_donor_macro_f1_transformer": round(lora_macro_f1, 4),
        "held_out_donor_macro_f1_baseline": round(float(base_macro_f1), 4),
        "unseen_dataset_macro_f1_transformer": None,
        "subgroup_macro_f1": fairness_summary,
        "subgroup_max_min_gap": subgroup_gaps,
        "num_test_cells": int(len(y_true)),
        "num_classes": int(len(id2label)),
    }
    Path(output_metrics_path).write_text(json.dumps(payload, indent=2, sort_keys=True), encoding="utf-8")
    print(f"\nSaved structured LoRA evaluation & fairness report to {output_metrics_path}")
    return payload
