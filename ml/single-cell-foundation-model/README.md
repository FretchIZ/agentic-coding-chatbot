# Human Single-Cell Foundation Model (Research Pipeline)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/FretchIZ/nesteir/blob/main/ml/single-cell-foundation-model/notebooks/track_a_colab_t4_walkthrough.ipynb)

A complete, transparent, and safety-first 8-step pipeline for building a small (~20–50M parameter) single-cell Transformer on a single free-tier GPU (~15 GB VRAM). Launch [`notebooks/track_a_colab_t4_walkthrough.ipynb`](./notebooks/track_a_colab_t4_walkthrough.ipynb) in Google Colab (T4 GPU) to run Steps 1–8 end-to-end on the public healthy human 10x PBMC 3k dataset.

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
| — | `review_cli.py` | Human-in-the-loop reviewer CLI for inspecting and resolving flagged predictions |
| — | `generate_model_card.py` | Auto-generates `MODEL_CARD.md` with `PASS` / `REVIEW REQUIRED` fairness checks |
| — | `biology_api_server.py` | Zero-dependency HTTP API + playground (`/api/predict`, `/api/predict-multicell`) |
| — | `multicell/multicell_model.py` | Hierarchical 2-level `MultiCellTissueTransformer` with chunked encoding & attention pooling |
| — | `multicell/multicell_safety.py` | Multi-cell batch 5-layer safety validator & healthy tissue cell-type composition analyzer |

## Track B: Fine-Tuning a Pretrained Model (Up to ~3B Params on 15 GB GPU)

[![Open Track B in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/FretchIZ/nesteir/blob/main/ml/single-cell-foundation-model/notebooks/track_b_pretrained_3b_qlora_colab.ipynb)

Located in `finetune_pretrained/` (install extras with `pip install -r finetune_pretrained/requirements_lora.txt`). Launch [`notebooks/track_b_pretrained_3b_qlora_colab.ipynb`](./notebooks/track_b_pretrained_3b_qlora_colab.ipynb) in Colab (T4 GPU) to run all 8 steps end-to-end:

| Step | File | Purpose |
| :--- | :--- | :--- |
| 1 | `finetune_pretrained/step1_choose_base_model.py` | Open-license & documented training-scope model-card validator (up to 3B) |
| 2 | `finetune_pretrained/step2_memory_planner.py` | 4-bit QLoRA + gradient checkpointing VRAM estimator (~15 GB GPU) |
| 3 | `finetune_pretrained/step3_prepare_non_overlapping_data.py` | Pretraining-overlap guard + donor-level 80/10/10 split |
| 4 | `finetune_pretrained/step4_align_vocabulary.py` | Gene symbol/Ensembl alignment & rank ordering to base model vocab |
| 5 | `finetune_pretrained/step5_lora_finetune.py` | 4-bit NF4 + LoRA fine-tuning with checkpointing and early stopping |
| 6 | `finetune_pretrained/step6_evaluate_lora.py` | Macro-F1, per-class, confusion matrix, baseline comparison & subgroup fairness |
| 7 | Reuses `step8_safety_gateway.py` & `review_cli.py` | 5-layer runtime safety, audit logging & human review queue |
| 8 | `finetune_pretrained/step8_release_adapter.py` | Versioned, SHA-256 checksummed **adapter-only** release bundler |

## Governance & Transparency
- **One-Page Scope Policy:** [`SCOPE_POLICY.md`](./SCOPE_POLICY.md)
- **Model Card:** [`MODEL_CARD.md`](./MODEL_CARD.md)
- **Automated CI:** [`.github/workflows/ml-safety-tests.yml`](../../.github/workflows/ml-safety-tests.yml)

## Quick Start

```bash
cd ml/single-cell-foundation-model
pip install -r requirements.txt

# Run all safety, transparency, memory-planner, and adapter-packaging tests (no GPU required)
python3 -m unittest discover -s tests -v

# Run Track A end-to-end (uses synthetic demo data by default)
python3 step1_dataset_checklist.py
python3 step2_clean_and_split.py
python3 step3_tokenize.py
python3 step4_model.py
python3 step5_pretrain.py
python3 step6_finetune.py
python3 step7_evaluate.py
python3 step8_safety_gateway.py
python3 review_cli.py
```

## Cloud GPU Live Token Streaming Deployment (`NESTEIR_MODEL_URL`)

Deploy [`cloud_inference_server.py`](./cloud_inference_server.py) to serve both the calibrated PyTorch `SingleCellClassifier` (`checkpoints/best_classifier.pt`) and an optional 4-bit QLoRA language model (`HF_BASE_MODEL` + `HF_LORA_ADAPTER`) over Server-Sent Events (`/api/generate` and `/v1/chat/completions`):

### Option A — Serverless T4 GPU on Modal (Recommended)
```bash
pip install modal && modal setup
# Optional: create a Modal secret with NESTEIR_MODEL_TOKEN (and HF_BASE_MODEL / HF_LORA_ADAPTER)
modal deploy ml/single-cell-foundation-model/modal_deploy.py
```

### Option B — Hugging Face Docker Space or Cloud Run (Port `7860`)
Build or push [`Dockerfile`](./Dockerfile) (trains and verifies `checkpoints/best_classifier.pt` at image build time and launches `uvicorn cloud_inference_server:app --host 0.0.0.0 --port 7860`):
```bash
docker build -t nesteir-inference ml/single-cell-foundation-model
docker run -p 7860:7860 -e NESTEIR_MODEL_TOKEN="$NESTEIR_MODEL_TOKEN" nesteir-inference
```

### Wire into Vercel (`apps/web`)
In **Vercel → Project Settings → Environment Variables**, set:
- `NESTEIR_MODEL_URL`: Base URL of your deployed endpoint (e.g., `https://<workspace>--nesteir-bio-inference-fastapi-app.modal.run` or `https://<org>-<space>.hf.space`)
- `NESTEIR_MODEL_TOKEN` *(optional)*: Shared Bearer token enforced by `cloud_inference_server.py`

Once configured, `/api/bioscholar/stream` automatically streams tokens live into `/chat` while running the 4-Agent Scientific Verification Pipeline (`Safety & Scope` → `Hybrid Literature` → `Evidence Synthesizer` → `Fact-Check & Trust`).

