"""Step 3: Gene vocabulary, rank-based ordering, top 2,048 tokens, and special tokens."""

import json
import numpy as np
try:
    import scanpy as sc
except ImportError:
    sc = None
import scipy.sparse as sp
import torch
from torch.utils.data import DataLoader, Dataset

PAD_ID, MASK_ID, START_ID, UNK_ID = 0, 1, 2, 3
MAX_LEN = 2048  # 1 <START> token + up to 2,047 ranked genes


def build_vocab(gene_names: list[str]) -> dict[str, int]:
    """Create gene-to-ID vocabulary strictly from the training split."""
    vocab = {"<PAD>": PAD_ID, "<MASK>": MASK_ID, "<START>": START_ID, "<UNK>": UNK_ID}
    for gene in gene_names:
        if gene not in vocab:
            vocab[gene] = len(vocab)
    return vocab


def tokenize_anndata(adata, vocab: dict[str, int], max_len: int = MAX_LEN) -> list[list[int]]:
    """Convert each cell into [START_ID, top_gene_1, top_gene_2, ...] sorted by expression."""
    X = adata.X
    gene_ids = np.array([vocab.get(g, UNK_ID) for g in adata.var_names], dtype=np.int64)
    max_genes = max_len - 1
    sequences: list[list[int]] = []

    for i in range(adata.n_obs):
        if sp.issparse(X):
            row = X[i]
            nz_idx = row.indices
            nz_vals = row.data
        else:
            row = np.asarray(X[i]).ravel()
            nz_idx = np.nonzero(row > 0)[0]
            nz_vals = row[nz_idx]

        order = np.argsort(-nz_vals)[:max_genes]
        ranked_gene_ids = gene_ids[nz_idx[order]].tolist()
        sequences.append([START_ID] + ranked_gene_ids)

    return sequences


class SingleCellDataset(Dataset):
    def __init__(self, sequences: list[list[int]], labels: list[int] | None = None):
        self.sequences = sequences
        self.labels = labels

    def __len__(self) -> int:
        return len(self.sequences)

    def __getitem__(self, idx: int) -> dict:
        item = {"input_ids": self.sequences[idx]}
        if self.labels is not None:
            item["label"] = self.labels[idx]
        return item


def pad_collate_fn(batch: list[dict]) -> dict[str, torch.Tensor]:
    """Dynamically pad each mini-batch to its longest cell sequence."""
    max_b = max(len(x["input_ids"]) for x in batch)
    input_ids = torch.full((len(batch), max_b), PAD_ID, dtype=torch.long)
    attention_mask = torch.zeros((len(batch), max_b), dtype=torch.long)

    for i, x in enumerate(batch):
        seq = x["input_ids"]
        input_ids[i, : len(seq)] = torch.tensor(seq, dtype=torch.long)
        attention_mask[i, : len(seq)] = 1

    out = {"input_ids": input_ids, "attention_mask": attention_mask}
    if "label" in batch[0]:
        out["labels"] = torch.tensor([x["label"] for x in batch], dtype=torch.long)
    return out


if __name__ == "__main__":
    train_ad = sc.read_h5ad("train.h5ad")
    val_ad = sc.read_h5ad("val.h5ad")
    test_ad = sc.read_h5ad("test.h5ad")

    vocab = build_vocab(list(train_ad.var_names))
    with open("gene_vocab.json", "w") as f:
        json.dump(vocab, f)

    cell_types = sorted(train_ad.obs["cell_type"].astype(str).unique())
    label2id = {ct: i for i, ct in enumerate(cell_types)}
    with open("label_map.json", "w") as f:
        json.dump(label2id, f)

    for name, ad_split in [("train", train_ad), ("val", val_ad), ("test", test_ad)]:
        seqs = tokenize_anndata(ad_split, vocab, max_len=MAX_LEN)
        labels = [label2id.get(str(ct), -1) for ct in ad_split.obs["cell_type"]]
        torch.save({"sequences": seqs, "labels": labels}, f"{name}_tokens.pt")
        avg_len = sum(len(s) for s in seqs) / max(len(seqs), 1)
        print(f"Saved {name}_tokens.pt | cells={len(seqs)} | avg_len={avg_len:.1f}")

    train_data = torch.load("train_tokens.pt", weights_only=True)
    loader = DataLoader(
        SingleCellDataset(train_data["sequences"], train_data["labels"]),
        batch_size=8,
        shuffle=True,
        collate_fn=pad_collate_fn,
    )
    batch = next(iter(loader))
    print("Vocab size:", len(vocab), "| Batch shape:", tuple(batch["input_ids"].shape))
