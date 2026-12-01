"""Step 2: Metadata safety filter, QC/normalization, and donor-level 80/10/10 split."""

import anndata as ad
import numpy as np
import pandas as pd
import scanpy as sc
from sklearn.model_selection import GroupShuffleSplit

EXCLUDED_TERMS = ("pathogen", "infected", "infection", "virus", "viral", "bacteria", "toxin")


def make_demo_anndata(n_cells: int = 600, n_genes: int = 300, n_donors: int = 10) -> ad.AnnData:
    """Create a small synthetic healthy human dataset for quick local testing."""
    rng = np.random.default_rng(42)
    counts = rng.poisson(lam=1.5, size=(n_cells, n_genes)).astype(np.float32)
    gene_names = [f"MT-GENE{i}" if i < 10 else f"GENE{i}" for i in range(n_genes)]
    obs = pd.DataFrame(
        {
            "donor_id": [f"donor_{i % n_donors}" for i in range(n_cells)],
            "organism": "Homo sapiens",
            "disease": "normal",
            "sex": rng.choice(["female", "male"], size=n_cells),
            "age": rng.choice(["20-39", "40-59", "60+"], size=n_cells),
            "tissue": rng.choice(["blood", "lung", "liver"], size=n_cells),
            "cell_type": rng.choice(["T cell", "B cell", "Monocyte"], size=n_cells),
        },
        index=[f"cell_{i}" for i in range(n_cells)],
    )
    var = pd.DataFrame(index=gene_names)
    return ad.AnnData(X=counts, obs=obs, var=var)


def metadata_safety_filter(adata: ad.AnnData) -> ad.AnnData:
    """Enforce strictly human, healthy/normal tissue scope before any processing."""
    keep = (
        (adata.obs["organism"].astype(str).str.lower() == "homo sapiens")
        & (adata.obs["disease"].astype(str).str.lower() == "normal")
    )
    for col in ("disease", "tissue", "assay", "sample_type"):
        if col in adata.obs:
            col_text = adata.obs[col].astype(str).str.lower()
            for term in EXCLUDED_TERMS:
                keep &= ~col_text.str.contains(term, regex=False)

    filtered = adata[keep].copy()
    print(f"Safety filter: kept {filtered.n_obs}/{adata.n_obs} cells")
    return filtered


def qc_and_normalize(
    adata: ad.AnnData,
    min_genes: int = 50,
    max_genes: int = 6000,
    max_mt_pct: float = 15.0,
    min_cells_per_gene: int = 3,
) -> ad.AnnData:
    """Apply quality filters, library-size normalization (10k), and log1p transform."""
    adata = adata.copy()
    adata.var["mt"] = adata.var_names.str.upper().str.startswith("MT-")
    sc.pp.calculate_qc_metrics(adata, qc_vars=["mt"], percent_top=None, log1p=False, inplace=True)

    sc.pp.filter_cells(adata, min_genes=min_genes)
    adata = adata[adata.obs["n_genes_by_counts"] <= max_genes].copy()
    adata = adata[adata.obs["pct_counts_mt"] <= max_mt_pct].copy()
    sc.pp.filter_genes(adata, min_cells=min_cells_per_gene)

    adata.layers["raw_counts"] = adata.X.copy()
    sc.pp.normalize_total(adata, target_sum=1e4)
    sc.pp.log1p(adata)

    print(f"After QC & norm: {adata.n_obs} cells x {adata.n_vars} genes")
    return adata


def donor_level_split(
    adata: ad.AnnData, seed: int = 42
) -> tuple[ad.AnnData, ad.AnnData, ad.AnnData]:
    """Split cells 80/10/10 grouped strictly by donor_id to prevent data leakage."""
    donors = adata.obs["donor_id"].values
    idx = np.arange(adata.n_obs)

    gss1 = GroupShuffleSplit(n_splits=1, test_size=0.20, random_state=seed)
    train_idx, temp_idx = next(gss1.split(idx, groups=donors))

    temp_donors = donors[temp_idx]
    gss2 = GroupShuffleSplit(n_splits=1, test_size=0.50, random_state=seed)
    val_rel, test_rel = next(gss2.split(temp_idx, groups=temp_donors))
    val_idx, test_idx = temp_idx[val_rel], temp_idx[test_rel]

    train_ad = adata[train_idx].copy()
    val_ad = adata[val_idx].copy()
    test_ad = adata[test_idx].copy()

    d_train = set(train_ad.obs["donor_id"])
    d_val = set(val_ad.obs["donor_id"])
    d_test = set(test_ad.obs["donor_id"])
    assert (
        d_train.isdisjoint(d_val) and d_train.isdisjoint(d_test) and d_val.isdisjoint(d_test)
    ), "Donor leakage detected across splits!"

    print(
        f"Split sizes -> Train: {train_ad.n_obs} ({len(d_train)} donors), "
        f"Val: {val_ad.n_obs} ({len(d_val)} donors), "
        f"Test: {test_ad.n_obs} ({len(d_test)} donors)"
    )
    return train_ad, val_ad, test_ad


if __name__ == "__main__":
    adata = make_demo_anndata()
    adata = metadata_safety_filter(adata)
    adata = qc_and_normalize(adata)
    train_ad, val_ad, test_ad = donor_level_split(adata)

    train_ad.write_h5ad("train.h5ad")
    val_ad.write_h5ad("val.h5ad")
    test_ad.write_h5ad("test.h5ad")
    print("Saved train.h5ad, val.h5ad, test.h5ad")
