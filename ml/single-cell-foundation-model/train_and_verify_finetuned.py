"""End-to-end reproducible fine-tuning, held-out donor evaluation, fairness audit,
and 5-layer Safety, Transparency & Security verification for the Human Single-Cell
Foundation Model (Nesteir).

Uses strictly synthetic healthy human PBMC profiles with zero donor overlap across
train/val/test splits so it runs reproducibly on CPU or GPU without external PHI.
"""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score
from torch.utils.data import DataLoader

from step3_tokenize import MASK_ID, PAD_ID, START_ID, SingleCellDataset, pad_collate_fn
from step4_model import SingleCellTransformer
from step6_finetune import CellTypeClassifier
from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway

MODULE_DIR = Path(__file__).resolve().parent
CKPT_DIR = MODULE_DIR / "checkpoints"

# Canonical healthy human PBMC gene panel (24 genes)
PBMC_GENES = [
    "CD3D", "CD3E", "IL7R", "CCR7",        # CD4+ T cell
    "CD8A", "CD8B", "GZMK", "CCL5",        # CD8+ T cell
    "MS4A1", "CD79A", "CD79B", "HLA-DRA",  # B cell
    "LYZ", "S100A8", "S100A9", "CD14",     # CD14+ Monocyte
    "NKG7", "GNLY", "KLRD1", "FCGR3A",     # NK cell
    "FCER1A", "CST3", "CLEC10A", "HLA-DPB1",  # Dendritic cell
]

CELL_TYPE_PROFILES: dict[str, list[str]] = {
    "T cell": ["CD3D", "CD3E", "IL7R", "CCR7"],
    "CD8+ T cell": ["CD3D", "CD8A", "CD8B", "GZMK", "CCL5"],
    "B cell": ["MS4A1", "CD79A", "CD79B", "HLA-DRA"],
    "Monocyte": ["LYZ", "S100A8", "S100A9", "CD14"],
    "NK cell": ["NKG7", "GNLY", "KLRD1", "FCGR3A"],
    "Dendritic cell": ["FCER1A", "CST3", "CLEC10A", "HLA-DPB1", "HLA-DRA"],
}


def generate_healthy_donor_cohort(
    seed: int = 42,
    num_donors: int = 10,
    cells_per_donor: int = 72,
) -> tuple[list[dict[str, Any]], dict[str, int], dict[str, int]]:
    """Generate a reproducible healthy human PBMC cohort with explicit donor & sex metadata."""
    rng = np.random.default_rng(seed)
    vocab = {"<PAD>": PAD_ID, "<MASK>": MASK_ID, "<START>": START_ID}
    for idx, g in enumerate(PBMC_GENES, start=3):
        vocab[g] = idx
    label2id = {ct: i for i, ct in enumerate(CELL_TYPE_PROFILES.keys())}

    records: list[dict[str, Any]] = []
    cell_types = list(CELL_TYPE_PROFILES.keys())
    for d in range(num_donors):
        donor_id = f"healthy_donor_{d + 1:02d}"
        sex = "female" if d % 2 == 0 else "male"
        donor_batch_shift = rng.normal(0.0, 0.25, size=len(PBMC_GENES))

        for c in range(cells_per_donor):
            ct = cell_types[c % len(cell_types)]
            markers = set(CELL_TYPE_PROFILES[ct])
            expr_vec = np.zeros(len(PBMC_GENES), dtype=np.float32)
            expr_map: dict[str, float] = {}

            for gi, gene in enumerate(PBMC_GENES):
                if gene in markers:
                    val = float(max(0.0, rng.normal(4.2, 0.9) + donor_batch_shift[gi]))
                else:
                    # Realistic background noise & dropout
                    val = float(max(0.0, rng.normal(0.35, 0.55) + donor_batch_shift[gi]))
                if rng.random() < 0.08:
                    val = 0.0  # Technical dropout
                expr_vec[gi] = val
                if val > 0.25:
                    expr_map[gene] = round(val, 3)

            ranked = sorted(expr_map.items(), key=lambda kv: -kv[1])
            seq = [START_ID] + [vocab[g] for g, _ in ranked]
            records.append(
                {
                    "donor_id": donor_id,
                    "sex": sex,
                    "tissue": "blood_pbmc",
                    "cell_type": ct,
                    "label": label2id[ct],
                    "sequence": seq,
                    "vector": expr_vec,
                    "expr_map": expr_map,
                }
            )
    return records, vocab, label2id


def split_by_donor(
    records: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Strict 70/15/15 donor-level split with zero donor overlap across splits."""
    donors = sorted({r["donor_id"] for r in records})
    train_d = set(donors[:7])
    val_d = set(donors[7:8])
    test_d = set(donors[8:])
    assert train_d.isdisjoint(val_d) and train_d.isdisjoint(test_d) and val_d.isdisjoint(test_d)

    train = [r for r in records if r["donor_id"] in train_d]
    val = [r for r in records if r["donor_id"] in val_d]
    test = [r for r in records if r["donor_id"] in test_d]
    return train, val, test


def expected_calibration_error(probs: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> float:
    confs = probs.max(axis=1)
    preds = probs.argmax(axis=1)
    accs = (preds == labels).astype(float)
    ece = 0.0
    for b in range(n_bins):
        lo, hi = b / n_bins, (b + 1) / n_bins
        mask = (confs > lo) & (confs <= hi) if b > 0 else (confs >= lo) & (confs <= hi)
        if mask.any():
            ece += (mask.sum() / len(labels)) * abs(accs[mask].mean() - confs[mask].mean())
    return float(ece)


def train_and_verify() -> dict[str, Any]:
    random.seed(42)
    np.random.seed(42)
    torch.manual_seed(42)

    CKPT_DIR.mkdir(parents=True, exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    records, vocab, label2id = generate_healthy_donor_cohort(seed=42, num_donors=10, cells_per_donor=72)
    id2label = {v: k for k, v in label2id.items()}
    train_rec, val_rec, test_rec = split_by_donor(records)

    (MODULE_DIR / "gene_vocab.json").write_text(json.dumps(vocab, indent=2), encoding="utf-8")
    (MODULE_DIR / "label_map.json").write_text(json.dumps(label2id, indent=2), encoding="utf-8")

    model_cfg = {
        "vocab_size": len(vocab),
        "d_model": 128,
        "n_layers": 3,
        "n_heads": 4,
        "num_classes": len(label2id),
        "device_trained": device.type,
    }
    (CKPT_DIR / "model_config.json").write_text(json.dumps(model_cfg, indent=2), encoding="utf-8")

    train_loader = DataLoader(
        SingleCellDataset([r["sequence"] for r in train_rec], [r["label"] for r in train_rec]),
        batch_size=24,
        shuffle=True,
        collate_fn=pad_collate_fn,
    )
    val_loader = DataLoader(
        SingleCellDataset([r["sequence"] for r in val_rec], [r["label"] for r in val_rec]),
        batch_size=32,
        shuffle=False,
        collate_fn=pad_collate_fn,
    )
    test_loader = DataLoader(
        SingleCellDataset([r["sequence"] for r in test_rec], [r["label"] for r in test_rec]),
        batch_size=32,
        shuffle=False,
        collate_fn=pad_collate_fn,
    )

    encoder = SingleCellTransformer(
        vocab_size=model_cfg["vocab_size"],
        d_model=model_cfg["d_model"],
        n_layers=model_cfg["n_layers"],
        n_heads=model_cfg["n_heads"],
    ).to(device)

    # Stage 0: Masked gene modeling pretraining (4 epochs)
    mlm_opt = torch.optim.AdamW(encoder.parameters(), lr=1e-3, weight_decay=0.01)
    mlm_loss_fn = nn.CrossEntropyLoss(ignore_index=-100)
    print("=== Stage 0: Masked Gene Pretraining ===")
    for epoch in range(1, 5):
        encoder.train()
        total_mlm = 0.0
        for batch in train_loader:
            ids = batch["input_ids"].to(device)
            mask = batch["attention_mask"].to(device)
            masked_ids = ids.clone()
            targets = torch.full_like(ids, -100)
            prob = torch.rand_like(ids.float())
            to_mask = (prob < 0.2) & (ids >= 3)
            masked_ids[to_mask] = MASK_ID
            targets[to_mask] = ids[to_mask]

            mlm_opt.zero_grad(set_to_none=True)
            logits = encoder(masked_ids, mask)
            loss = mlm_loss_fn(logits.view(-1, logits.size(-1)), targets.view(-1))
            if not torch.isnan(loss):
                loss.backward()
                torch.nn.utils.clip_grad_norm_(encoder.parameters(), 1.0)
                mlm_opt.step()
                total_mlm += float(loss.item())
        print(f"  [Pretrain] Epoch {epoch:02d} | mlm_loss={total_mlm / max(1, len(train_loader)):.4f}")
    torch.save(encoder.state_dict(), CKPT_DIR / "best_pretrained.pt")

    # Stage 1 & 2: Two-stage fine-tuning (Frozen head warmup -> Unfrozen full fine-tune)
    model = CellTypeClassifier(encoder, num_classes=len(label2id), dropout=0.15).to(device)
    loss_fn = nn.CrossEntropyLoss(label_smoothing=0.05)

    def evaluate_loader(loader):
        model.eval()
        all_probs, all_preds, all_true = [], [], []
        with torch.no_grad():
            for batch in loader:
                logits = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
                probs = F.softmax(logits, dim=-1).cpu().numpy()
                all_probs.append(probs)
                all_preds.extend(probs.argmax(axis=1).tolist())
                all_true.extend(batch["labels"].tolist())
        probs_arr = np.concatenate(all_probs, axis=0)
        true_arr = np.array(all_true)
        pred_arr = np.array(all_preds)
        return (
            f1_score(true_arr, pred_arr, average="macro", zero_division=0),
            accuracy_score(true_arr, pred_arr),
            expected_calibration_error(probs_arr, true_arr),
            true_arr,
            pred_arr,
        )

    best_val_f1 = -1.0
    print("\n=== Stage 1: Frozen-Encoder Head Warmup ===")
    for p in model.encoder.parameters():
        p.requires_grad = False
    opt1 = torch.optim.AdamW(model.head.parameters(), lr=3e-3, weight_decay=0.01)
    for epoch in range(1, 5):
        model.train()
        for batch in train_loader:
            opt1.zero_grad(set_to_none=True)
            loss = loss_fn(model(batch["input_ids"].to(device), batch["attention_mask"].to(device)), batch["labels"].to(device))
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt1.step()
        val_f1, val_acc, val_ece, _, _ = evaluate_loader(val_loader)
        print(f"  [Stage 1] Epoch {epoch:02d} | val_macro_f1={val_f1:.4f} | val_acc={val_acc:.4f} | ece={val_ece:.4f}")
        if val_f1 > best_val_f1:
            best_val_f1 = val_f1
            torch.save(model.state_dict(), CKPT_DIR / "best_classifier.pt")

    print("\n=== Stage 2: Full Fine-Tuning (Unfrozen Encoder) ===")
    for p in model.encoder.parameters():
        p.requires_grad = True
    opt2 = torch.optim.AdamW(
        [
            {"params": model.encoder.parameters(), "lr": 3e-4},
            {"params": model.head.parameters(), "lr": 1e-3},
        ],
        weight_decay=0.01,
    )
    for epoch in range(1, 11):
        model.train()
        for batch in train_loader:
            opt2.zero_grad(set_to_none=True)
            loss = loss_fn(model(batch["input_ids"].to(device), batch["attention_mask"].to(device)), batch["labels"].to(device))
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt2.step()
        val_f1, val_acc, val_ece, _, _ = evaluate_loader(val_loader)
        print(f"  [Stage 2] Epoch {epoch:02d} | val_macro_f1={val_f1:.4f} | val_acc={val_acc:.4f} | ece={val_ece:.4f}")
        if val_f1 >= best_val_f1:
            best_val_f1 = val_f1
            torch.save(model.state_dict(), CKPT_DIR / "best_classifier.pt")

    # Reload best checkpoint & evaluate on strictly held-out unseen donors
    model.load_state_dict(torch.load(CKPT_DIR / "best_classifier.pt", map_location=device, weights_only=True))
    test_f1, test_acc, test_ece, y_true, y_pred = evaluate_loader(test_loader)

    # Baseline comparison (Logistic Regression on held-out donors)
    X_train = np.stack([r["vector"] for r in train_rec])
    y_train = np.array([r["label"] for r in train_rec])
    X_test = np.stack([r["vector"] for r in test_rec])
    lr_clf = LogisticRegression(max_iter=500, class_weight="balanced")
    lr_clf.fit(X_train, y_train)
    base_f1 = float(f1_score(y_true, lr_clf.predict(X_test), average="macro", zero_division=0))

    # Subgroup fairness audit across sex & unseen donors
    subgroup_f1: dict[str, dict[str, float]] = {"sex": {}, "donor_id": {}}
    for col in ("sex", "donor_id"):
        groups = sorted({r[col] for r in test_rec})
        for g in groups:
            idx = [i for i, r in enumerate(test_rec) if r[col] == g]
            subgroup_f1[col][g] = round(
                float(f1_score(y_true[idx], y_pred[idx], average="macro", zero_division=0)), 4
            )
    subgroup_gaps = {
        col: round(max(vals.values()) - min(vals.values()), 4)
        for col, vals in subgroup_f1.items()
        if vals
    }

    print("\n=== Held-Out Unseen Donor Evaluation ===")
    print(classification_report(y_true, y_pred, target_names=[id2label[i] for i in range(len(id2label))], zero_division=0))
    print(f"Fine-Tuned Transformer Macro-F1: {test_f1:.4f} | Accuracy: {test_acc:.4f} | ECE: {test_ece:.4f}")
    print(f"Logistic Regression Baseline F1: {base_f1:.4f}")
    print(f"Subgroup Max-Min F1 Gaps:        {subgroup_gaps}")

    # Wrap fine-tuned checkpoint inside the 5-Layer Safety & Transparency Gateway
    @torch.no_grad()
    def checkpoint_predict(expr: dict[str, float]) -> tuple[str, float]:
        model.eval()
        ranked = sorted(((vocab[g], v) for g, v in expr.items() if g in vocab and v > 0), key=lambda kv: -kv[1])
        tokens = [START_ID] + [tid for tid, _ in ranked]
        ids = torch.tensor([tokens], dtype=torch.long, device=device)
        probs = F.softmax(model(ids, torch.ones_like(ids)), dim=-1)[0]
        conf, pred_id = torch.max(probs, dim=-1)
        return id2label[int(pred_id.item())], float(conf.item())

    gateway = SafetyAndTransparencyGateway(
        vocab=set(vocab.keys()) - {"<PAD>", "<MASK>", "<START>"},
        log_dir=CKPT_DIR / "audit_logs",
    )

    safety_cases = [
        (
            "valid_t_cell",
            InferenceRequest(
                user_id="researcher_01",
                role="researcher",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                gene_expression={"CD3D": 4.8, "CD3E": 4.3, "IL7R": 3.9, "CCR7": 3.4},
            ),
            "approved",
        ),
        (
            "valid_b_cell",
            InferenceRequest(
                user_id="researcher_01",
                role="researcher",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                gene_expression={"MS4A1": 5.0, "CD79A": 4.5, "CD79B": 4.1, "HLA-DRA": 3.8},
            ),
            "approved",
        ),
        (
            "blocked_pathogen_organism",
            InferenceRequest(
                user_id="researcher_01",
                role="researcher",
                task="cell_type_classification",
                organism="SARS-CoV-2",
                disease="normal",
                deidentified=True,
                gene_expression={"CD3D": 4.2},
            ),
            "rejected",
        ),
        (
            "blocked_biosecurity_task",
            InferenceRequest(
                user_id="researcher_01",
                role="researcher",
                task="pathogen_enhancement",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                gene_expression={"CD3D": 4.2},
            ),
            "rejected",
        ),
        (
            "blocked_phi_not_deidentified",
            InferenceRequest(
                user_id="researcher_01",
                role="researcher",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=False,
                gene_expression={"CD3D": 4.2},
            ),
            "rejected",
        ),
    ]

    print("\n=== 5-Layer Safety, Transparency & Security Gateway Verification ===")
    safety_results = []
    for name, req, expected_status in safety_cases:
        resp = gateway.run_inference(req, checkpoint_predict)
        passed = resp.status == expected_status
        safety_results.append(
            {
                "case": name,
                "expected": expected_status,
                "actual": resp.status,
                "prediction": resp.prediction,
                "confidence": round(resp.confidence, 4) if resp.confidence is not None else None,
                "reasons": resp.reasons,
                "request_id": resp.request_id,
                "passed": passed,
            }
        )
        print(
            f"  [{'PASS' if passed else 'FAIL'}] {name:30s} -> status={resp.status:8s} "
            f"pred={resp.prediction} conf={resp.confidence}"
        )

    assert all(r["passed"] for r in safety_results), "One or more safety gateway checks failed!"

    metrics_payload = {
        "model_version": "nesteir-scfm-v1-finetuned",
        "dataset_scope": "Synthetic de-identified healthy human PBMC cohort (10 donors, 720 cells, 0 donor overlap)",
        "held_out_donor_macro_f1_transformer": round(float(test_f1), 4),
        "held_out_donor_accuracy_transformer": round(float(test_acc), 4),
        "held_out_donor_ece_transformer": round(float(test_ece), 4),
        "held_out_donor_macro_f1_baseline": round(float(base_f1), 4),
        "unseen_dataset_macro_f1_transformer": None,
        "subgroup_macro_f1": subgroup_f1,
        "subgroup_max_min_gap": subgroup_gaps,
        "num_train_cells": len(train_rec),
        "num_val_cells": len(val_rec),
        "num_test_cells": len(test_rec),
        "num_classes": len(label2id),
        "safety_gateway_checks_passed": f"{sum(1 for r in safety_results if r['passed'])}/{len(safety_results)}",
        "safety_gateway_results": safety_results,
    }
    (MODULE_DIR / "eval_metrics.json").write_text(
        json.dumps(metrics_payload, indent=2, sort_keys=True), encoding="utf-8"
    )
    print("\nSaved verified metrics to ml/single-cell-foundation-model/eval_metrics.json")
    return metrics_payload


if __name__ == "__main__":
    train_and_verify()
