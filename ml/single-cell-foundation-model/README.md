# Educational Single-Cell Foundation Model (Human-Cell Biology)

A complete, transparent, and safety-first 8-step pipeline for building a small (~20–50M parameter) single-cell Transformer on a single free-tier GPU (~15 GB VRAM).

## Pipeline Overview

| Step | File | Purpose |
| :--- | :--- | :--- |
| 1 | `step1_dataset_checklist.py` | Open-license (`CC0` / `CC-BY-4.0`) & healthy human dataset validator |
| 2 | `step2_clean_and_split.py` | Metadata safety filter, QC, `normalize_total` + `log1p`, leakage-free donor 80/10/10 split |
| 3 | `step3_tokenize.py` | Gene vocabulary, rank-based ordering, top 2,048 tokens, special tokens, dynamic padding |
| 4 | `step4_model.py` | 6–8 layer Pre-LN Transformer encoder (`d_model=512`), AMP & gradient accumulation |
| 5 | `step5_pretrain.py` | 15% masked gene modeling, warm-up + cosine decay, checkpointing, early stopping |
| 6 | `step6_finetune.py` | Two-stage cell-type classification fine-tuning (frozen head warm-up -> low-LR unfreeze) |
| 7 | `step7_evaluate.py` | Macro-F1, per-class report, confusion matrix, linear baseline, subgroup fairness, unseen dataset |
| 8 | `step8_safety_gateway.py` | Access control, metadata filter, input validation, JSONL audit log, human review queue |

## Governance & Transparency
- **One-Page Scope Policy:** [`SCOPE_POLICY.md`](./SCOPE_POLICY.md)
- **Model Card:** [`MODEL_CARD.md`](./MODEL_CARD.md)

## Quick Start

```bash
cd ml/single-cell-foundation-model
pip install -r requirements.txt

# Run the safety & checklist unit tests (no GPU required)
python3 -m unittest discover -s tests -v

# Run the full educational pipeline end-to-end (uses synthetic demo data by default)
python3 step1_dataset_checklist.py
python3 step2_clean_and_split.py
python3 step3_tokenize.py
python3 step4_model.py
python3 step5_pretrain.py
python3 step6_finetune.py
python3 step7_evaluate.py
python3 step8_safety_gateway.py
```
