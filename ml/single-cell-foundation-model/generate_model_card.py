"""Automated Model Card & Fairness Report generator from Step 7 evaluation outputs."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


def _fmt_score(val: float | None) -> str:
    return f"{val:.4f}" if isinstance(val, (int, float)) else "*Not evaluated*"


def render_model_card(
    metrics: dict,
    model_name: str = "SingleCellTransformer-Edu (Track A)",
    dataset_attribution: str = "10x Genomics Healthy Human PBMC / Tabula Sapiens (CC-BY-4.0)",
    fairness_gap_threshold: float = 0.10,
) -> str:
    """Render a transparent Markdown Model Card populated with real Step 7 metrics and fairness flags."""
    now_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    tf_f1 = metrics.get("held_out_donor_macro_f1_transformer")
    base_f1 = metrics.get("held_out_donor_macro_f1_baseline")
    unseen_f1 = metrics.get("unseen_dataset_macro_f1_transformer")
    gaps: dict[str, float] = metrics.get("subgroup_max_min_gap", {})

    fairness_alerts: list[str] = []
    gap_rows: list[str] = []
    for col in ("sex", "age", "development_stage", "tissue", "donor_id"):
        if col not in gaps:
            continue
        gap = float(gaps[col])
        status = "PASS" if gap <= fairness_gap_threshold else "REVIEW REQUIRED"
        if status != "PASS":
            fairness_alerts.append(
                f"- **{col}**: max-min macro-F1 gap `{gap:.4f}` exceeds threshold `{fairness_gap_threshold:.2f}`."
            )
        gap_rows.append(f"| Max-Min Subgroup Gap (`{col}`) | — | `{gap:.4f}` ({status}) |")

    if not gap_rows:
        gap_rows.append("| Max-Min Subgroup Gaps | — | *No subgroup metadata evaluated* |")

    alerts_block = (
        "\n".join(fairness_alerts)
        if fairness_alerts
        else f"- All evaluated subgroup gaps are within the `{fairness_gap_threshold:.2f}` fairness threshold."
    )

    rows_str = "\n".join(gap_rows)
    return f"""# Model Card — {model_name}

*Auto-generated on {now_utc} by `generate_model_card.py`.*

## 1. Model Details
- **Model Name:** `{model_name}`
- **Architecture:** Pre-LN Transformer Encoder (`d_model=512`, `n_layers=6`, `n_heads=8`, `d_ff=2048`, `max_len=2048`, weight-tied MLM head)
- **Compute Budget:** Single free-tier GPU (~15 GB VRAM) using FP16 mixed precision (`torch.amp`) and gradient accumulation
- **Dataset Attribution:** {dataset_attribution}

## 2. Intended & Out-of-Scope Uses
- **Intended Use:** Non-clinical scientific research cell-type classification and gene expression pattern analysis on public, de-identified healthy human single-cell RNA-seq data.
- **Strictly Prohibited:** Clinical diagnosis, identifiable patient records, pathogen design or enhancement, toxin production, or any biosecurity-sensitive task (see [`SCOPE_POLICY.md`](./SCOPE_POLICY.md)).

## 3. Quantitative Evaluation & Baseline Comparison

| Metric | Logistic Regression Baseline | Single-Cell Transformer |
| :--- | :---: | :---: |
| Held-Out Donor Macro-F1 | {_fmt_score(base_f1)} | {_fmt_score(tf_f1)} |
| Unseen-Dataset Macro-F1 | — | {_fmt_score(unseen_f1)} |
{rows_str}

- **Held-out test cells:** `{metrics.get("num_test_cells", "N/A")}` across `{metrics.get("num_classes", "N/A")}` cell types.

## 4. Automated Fairness Audit (Threshold <= {fairness_gap_threshold:.2f})
{alerts_block}

## 5. Runtime Safety & Transparency Layers
All inference must be routed through [`step8_safety_gateway.py`](./step8_safety_gateway.py):
1. Role-based access control and task allowlist (`cell_type_classification`, `expression_pattern_analysis`).
2. Metadata safety filter (`Homo sapiens`, `disease == "normal"`, confirmed de-identified).
3. Input validation (gene symbol regex, numeric bounds, NaN/Inf rejection).
4. Append-only usage audit log (`logs/usage_audit.jsonl`).
5. Human review queue (`logs/human_review_queue.jsonl`) for low-confidence or high unknown-gene predictions, resolved via [`review_cli.py`](./review_cli.py).
"""


def generate_model_card_file(
    metrics_path: str | Path = "eval_metrics.json",
    output_path: str | Path = "MODEL_CARD.md",
    fairness_gap_threshold: float = 0.10,
) -> Path:
    metrics = json.loads(Path(metrics_path).read_text(encoding="utf-8"))
    md = render_model_card(metrics, fairness_gap_threshold=fairness_gap_threshold)
    out = Path(output_path)
    out.write_text(md, encoding="utf-8")
    return out


if __name__ == "__main__":
    out_file = generate_model_card_file()
    print(f"Updated {out_file} from eval_metrics.json")
