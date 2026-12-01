"""Track B — Step 3: Prepare a non-overlapping labeled dataset with donor-level 80/10/10 splits."""

from __future__ import annotations

import sys
from pathlib import Path

PARENT_DIR = Path(__file__).resolve().parent.parent
if str(PARENT_DIR) not in sys.path:
    sys.path.insert(0, str(PARENT_DIR))


def verify_no_pretraining_overlap(
    candidate_dataset_id: str,
    pretraining_dataset_ids: set[str],
    candidate_donor_ids: set[str] | None = None,
    pretraining_donor_ids: set[str] | None = None,
) -> tuple[bool, list[str]]:
    """Ensure the fine-tuning dataset and donors were NOT in the base model's pretraining data."""
    issues: list[str] = []
    norm_pre = {d.strip().lower() for d in pretraining_dataset_ids}
    if candidate_dataset_id.strip().lower() in norm_pre:
        issues.append(
            f"Dataset '{candidate_dataset_id}' overlaps with base model pretraining datasets"
        )
    if candidate_donor_ids and pretraining_donor_ids:
        shared_donors = candidate_donor_ids.intersection(pretraining_donor_ids)
        if shared_donors:
            issues.append(f"Found {len(shared_donors)} donor(s) overlapping with pretraining set")
    return (len(issues) == 0, issues)


if __name__ == "__main__":
    from step2_clean_and_split import donor_level_split, make_demo_anndata, metadata_safety_filter, qc_and_normalize

    pretrain_cohorts = {"Genecorpus-30M", "CELLxGENE-2023"}
    fine_tune_cohort = "HCA-Healthy-PBMC-2025-New"

    ok, reasons = verify_no_pretraining_overlap(fine_tune_cohort, pretrain_cohorts)
    if not ok:
        raise ValueError(f"Pretraining overlap detected: {reasons}")
    print(f"[OK] '{fine_tune_cohort}' confirmed non-overlapping with pretraining corpora.")

    adata = make_demo_anndata(n_cells=600, n_genes=300, n_donors=10)
    adata = metadata_safety_filter(adata)
    adata = qc_and_normalize(adata)
    train_ad, val_ad, test_ad = donor_level_split(adata, seed=42)

    train_ad.write_h5ad("ft_train.h5ad")
    val_ad.write_h5ad("ft_val.h5ad")
    test_ad.write_h5ad("ft_test.h5ad")
    print("Saved ft_train.h5ad, ft_val.h5ad, ft_test.h5ad")
