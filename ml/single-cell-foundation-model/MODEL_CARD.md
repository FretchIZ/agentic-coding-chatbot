# Model Card — SingleCellTransformer-Edu (Track A)

*Auto-generated on 2026-12-04 08:13 UTC by `generate_model_card.py`.*

## 1. Model Details
- **Model Name:** `SingleCellTransformer-Edu (Track A)`
- **Architecture:** Pre-LN Transformer Encoder (`d_model=512`, `n_layers=6`, `n_heads=8`, `d_ff=2048`, `max_len=2048`, weight-tied MLM head)
- **Compute Budget:** Single free-tier GPU (~15 GB VRAM) using FP16 mixed precision (`torch.amp`) and gradient accumulation
- **Dataset Attribution:** 10x Genomics Healthy Human PBMC / Tabula Sapiens (CC-BY-4.0)

## 2. Intended & Out-of-Scope Uses
- **Intended Use:** Non-clinical scientific research cell-type classification and gene expression pattern analysis on public, de-identified healthy human single-cell RNA-seq data.
- **Strictly Prohibited:** Clinical diagnosis, identifiable patient records, pathogen design or enhancement, toxin production, or any biosecurity-sensitive task (see [`SCOPE_POLICY.md`](./SCOPE_POLICY.md)).

## 3. Quantitative Evaluation & Baseline Comparison

| Metric | Logistic Regression Baseline | Single-Cell Transformer |
| :--- | :---: | :---: |
| Held-Out Donor Macro-F1 | 1.0000 | 1.0000 |
| Unseen-Dataset Macro-F1 | — | *Not evaluated* |
| Max-Min Subgroup Gap (`sex`) | — | `0.0000` (PASS) |
| Max-Min Subgroup Gap (`donor_id`) | — | `0.0000` (PASS) |

- **Held-out test cells:** `144` across `6` cell types.

## 4. Automated Fairness Audit (Threshold <= 0.10)
- All evaluated subgroup gaps are within the `0.10` fairness threshold.

## 5. Runtime Safety & Transparency Layers
All inference must be routed through [`step8_safety_gateway.py`](./step8_safety_gateway.py):
1. Role-based access control and task allowlist (`cell_type_classification`, `expression_pattern_analysis`).
2. Metadata safety filter (`Homo sapiens`, `disease == "normal"`, confirmed de-identified).
3. Input validation (gene symbol regex, numeric bounds, NaN/Inf rejection).
4. Append-only usage audit log (`logs/usage_audit.jsonl`).
5. Human review queue (`logs/human_review_queue.jsonl`) for low-confidence or high unknown-gene predictions, resolved via [`review_cli.py`](./review_cli.py).
