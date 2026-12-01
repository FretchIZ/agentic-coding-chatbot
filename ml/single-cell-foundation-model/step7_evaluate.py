"""Step 7: Evaluation (macro-F1, per-class, confusion matrix, baseline, fairness, unseen dataset)."""

import json
import numpy as np
import pandas as pd
import scanpy as sc
import torch
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from torch.utils.data import DataLoader

from step2_clean_and_split import metadata_safety_filter, qc_and_normalize
from step3_tokenize import SingleCellDataset, pad_collate_fn, tokenize_anndata
from step4_model import SingleCellTransformer
from step6_finetune import CellTypeClassifier


@torch.no_grad()
def predict_transformer(model, sequences: list[list[int]], device) -> np.ndarray:
    model.eval()
    loader = DataLoader(
        SingleCellDataset(sequences), batch_size=16, shuffle=False, collate_fn=pad_collate_fn
    )
    preds = []
    for batch in loader:
        logits = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
        preds.extend(logits.argmax(dim=-1).cpu().tolist())
    return np.array(preds)


def run_baseline(train_ad, test_ad, label2id: dict[str, int]) -> tuple[np.ndarray, float]:
    y_train = np.array([label2id[str(c)] for c in train_ad.obs["cell_type"]])
    y_test = np.array([label2id[str(c)] for c in test_ad.obs["cell_type"]])

    clf = LogisticRegression(max_iter=500, class_weight="balanced")
    clf.fit(train_ad.X, y_train)
    preds = clf.predict(test_ad.X)
    return preds, f1_score(y_test, preds, average="macro", zero_division=0)


def fairness_report(
    obs_df: pd.DataFrame, y_true: np.ndarray, y_pred: np.ndarray, group_cols: list[str]
) -> dict[str, dict[str, float]]:
    """Compute macro-F1 across sex, age, tissue, and donor_id subgroups."""
    summary: dict[str, dict[str, float]] = {}
    print("\n=== Fairness / Subgroup Check ===")
    for col in group_cols:
        if col not in obs_df.columns:
            print(f"  [Skip] Column '{col}' not present in metadata.")
            continue
        scores: dict[str, tuple[int, float]] = {}
        for val, idx in obs_df.groupby(col, observed=True).indices.items():
            if len(idx) < 5:
                continue
            scores[str(val)] = (
                len(idx),
                f1_score(y_true[idx], y_pred[idx], average="macro", zero_division=0),
            )
        if not scores:
            continue
        f1_vals = [v[1] for v in scores.values()]
        gap = max(f1_vals) - min(f1_vals)
        summary[col] = {k: v[1] for k, v in scores.items()}
        print(f"\nGroup: {col} (max-min gap = {gap:.3f})")
        for k, (n, s) in sorted(scores.items()):
            print(f"  {k:20s} | n={n:4d} | macro-F1={s:.3f}")
    return summary


def evaluate_unseen_dataset(h5ad_path: str, model, vocab: dict, label2id: dict, device) -> float:
    ad_ext = sc.read_h5ad(h5ad_path)
    ad_ext = metadata_safety_filter(ad_ext)
    ad_ext = qc_and_normalize(ad_ext)

    known_mask = ad_ext.obs["cell_type"].astype(str).isin(label2id)
    ad_ext = ad_ext[known_mask].copy()
    seqs = tokenize_anndata(ad_ext, vocab)
    y_true = np.array([label2id[str(c)] for c in ad_ext.obs["cell_type"]])
    y_pred = predict_transformer(model, seqs, device)
    ext_f1 = f1_score(y_true, y_pred, average="macro", zero_division=0)
    print(f"\nUnseen dataset ({h5ad_path}) | cells={len(y_true)} | macro-F1={ext_f1:.4f}")
    return ext_f1


def main() -> None:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    with open("gene_vocab.json") as f:
        vocab = json.load(f)
    with open("label_map.json") as f:
        label2id = json.load(f)
    id2label = [k for k, _ in sorted(label2id.items(), key=lambda kv: kv[1])]

    train_ad = sc.read_h5ad("train.h5ad")
    test_ad = sc.read_h5ad("test.h5ad")
    test_tokens = torch.load("test_tokens.pt", weights_only=True)

    encoder = SingleCellTransformer(vocab_size=len(vocab), d_model=512, n_layers=6, n_heads=8)
    model = CellTypeClassifier(encoder, num_classes=len(label2id)).to(device)
    model.load_state_dict(
        torch.load("checkpoints/best_classifier.pt", map_location=device, weights_only=True)
    )

    y_true = np.array(test_tokens["labels"])
    valid = y_true >= 0
    y_true = y_true[valid]
    seqs = [s for s, ok in zip(test_tokens["sequences"], valid) if ok]
    test_ad_valid = test_ad[valid].copy()

    y_pred = predict_transformer(model, seqs, device)
    tf_macro_f1 = f1_score(y_true, y_pred, average="macro", zero_division=0)

    print("=== Transformer Per-Class Report ===")
    print(classification_report(y_true, y_pred, target_names=id2label, zero_division=0))

    print("=== Confusion Matrix (rows=True, cols=Pred) ===")
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(id2label))))
    print(pd.DataFrame(cm, index=id2label, columns=id2label))

    _, base_macro_f1 = run_baseline(train_ad, test_ad_valid, label2id)
    print("\n=== Model Comparison (Held-Out Donors) ===")
    print(f"  Logistic Regression Baseline Macro-F1: {base_macro_f1:.4f}")
    print(f"  Single-Cell Transformer Macro-F1:      {tf_macro_f1:.4f}")

    fairness_summary = fairness_report(
        test_ad_valid.obs,
        y_true,
        y_pred,
        group_cols=["sex", "age", "development_stage", "tissue", "donor_id"],
    )

    subgroup_gaps = {}
    for col, group_scores in fairness_summary.items():
        if group_scores:
            vals = list(group_scores.values())
            subgroup_gaps[col] = round(max(vals) - min(vals), 4)

    metrics_payload = {
        "held_out_donor_macro_f1_transformer": round(float(tf_macro_f1), 4),
        "held_out_donor_macro_f1_baseline": round(float(base_macro_f1), 4),
        "unseen_dataset_macro_f1_transformer": None,
        "subgroup_macro_f1": fairness_summary,
        "subgroup_max_min_gap": subgroup_gaps,
        "num_test_cells": int(len(y_true)),
        "num_classes": int(len(id2label)),
    }
    with open("eval_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics_payload, f, indent=2, sort_keys=True)
    print("\nSaved structured evaluation & fairness report to eval_metrics.json")


if __name__ == "__main__":
    main()
