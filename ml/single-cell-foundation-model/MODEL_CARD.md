# Model Card — Educational Human Single-Cell Transformer

## 1. Model Details
- **Model Name:** `SingleCellTransformer-Edu` (Track A)
- **Architecture:** Pre-LN Transformer Encoder (`d_model=512`, `n_layers=6`, `n_heads=8`, `d_ff=2048`, `max_len=2048`, weight-tied MLM head)
- **Parameter Count:** ~33M parameters on a ~25,000-gene human vocabulary (~20–50M range; scales with vocabulary size and 6–8 layers)
- **Tokenization:** Rank-ordered expressed human genes per cell, prepended with `<START>`, capped at 2,048 tokens (`<PAD>=0`, `<MASK>=1`, `<START>=2`, `<UNK>=3`)
- **Compute Budget:** Designed for a single free-tier GPU (~15 GB VRAM) using FP16 mixed precision (`torch.amp`) and gradient accumulation
- **License:** Educational / Open-Source (ensure compatibility with dataset `CC-BY-4.0` / `CC0` attributions)

## 2. Intended Use & Out-of-Scope Uses
- **Intended Use:** Classroom learning, cell-type classification on healthy human single-cell RNA-seq data, and gene expression representation analysis.
- **Out-of-Scope / Prohibited Uses:** Clinical diagnosis, patient care, processing personal medical records, pathogen design/enhancement, toxin production, or any biosecurity-sensitive application (see [`SCOPE_POLICY.md`](./SCOPE_POLICY.md)).

## 3. Training Data & Leakage Prevention
- **Approved Public Sources:** Open-license (`CC0` or `CC-BY-4.0`), de-identified healthy human single-cell atlases (e.g., 10x Genomics PBMC, Tabula Sapiens, healthy CZ CELLxGENE Census subsets).
- **Preprocessing:** Metadata safety filter (`Homo sapiens`, `disease == "normal"`), mitochondrial & gene-count QC filters, library-size normalization (`1e4`), and `log1p`.
- **Splitting Strategy:** Strict **donor-level 80/10/10** split (`GroupShuffleSplit` on `donor_id`) to guarantee zero donor overlap across train, validation, and test sets.

## 4. Training Procedure
1. **Self-Supervised Pretraining (`step5_pretrain.py`):** 15% masked gene modeling (BERT 80/10/10 masking), AdamW, 10% linear warm-up + cosine decay, gradient clipping, frequent checkpointing, and early stopping.
2. **Supervised Fine-Tuning (`step6_finetune.py`):** Two-stage training on the `<START>` token representation—Stage 1 freezes the encoder (`lr=1e-3`), Stage 2 unfreezes the encoder (`lr=2e-5`) and selects the best checkpoint by validation macro-F1.

## 5. Evaluation & Fairness Protocol (`step7_evaluate.py`)
Fill in the table below after running `step7_evaluate.py` on your chosen public dataset:

| Metric | Logistic Regression Baseline | Single-Cell Transformer |
| :--- | :---: | :---: |
| Held-Out Donor Macro-F1 | *TBD* | *TBD* |
| Unseen-Dataset Macro-F1 | *TBD* | *TBD* |
| Max-Min Subgroup Gap (`sex`) | *TBD* | *TBD* |
| Max-Min Subgroup Gap (`age`) | *TBD* | *TBD* |
| Max-Min Subgroup Gap (`tissue`) | *TBD* | *TBD* |
| Max-Min Subgroup Gap (`donor_id`) | *TBD* | *TBD* |

## 6. Limitations, Risks & Safety Controls
- **Dataset Size & Domain Shift:** Small training sets can underperform linear baselines and degrade on unseen sequencing technologies or tissues.
- **Demographic Representation:** Public single-cell atlases may underrepresent certain age groups, ancestries, or tissues; always inspect the Step 7 fairness report.
- **Runtime Safeguards:** All inference must be routed through `step8_safety_gateway.py` (access control, metadata filter, input validation, audit logging, and human review queue for low-confidence or high-unknown-gene outputs).
