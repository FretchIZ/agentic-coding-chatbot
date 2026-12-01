"""Track B — Step 4: Align fine-tuning genes and ordering to the pretrained base model's vocabulary."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class AlignmentReport:
    total_input_genes: int
    matched_genes: int
    unmatched_genes: int
    coverage_ratio: float


def align_cell_to_base_vocab(
    gene_expression: dict[str, float],
    base_vocab: dict[str, int],
    start_token_id: int = 2,
    max_len: int = 2048,
    symbol_aliases: dict[str, str] | None = None,
) -> tuple[list[int], AlignmentReport]:
    """Map gene symbols/Ensembl IDs into base_vocab IDs and rank-order expressed genes."""
    aliases = symbol_aliases or {}
    matched_pairs: list[tuple[int, float]] = []
    unmatched = 0

    for gene, val in gene_expression.items():
        canonical = aliases.get(gene, gene)
        token_id = base_vocab.get(canonical)
        if token_id is None:
            unmatched += 1
            continue
        if val > 0:
            matched_pairs.append((token_id, float(val)))

    # Sort highest-to-lowest expression and cap at max_len - 1
    matched_pairs.sort(key=lambda kv: -kv[1])
    token_ids = [start_token_id] + [tid for tid, _ in matched_pairs[: max_len - 1]]

    total = len(gene_expression)
    matched = total - unmatched
    report = AlignmentReport(
        total_input_genes=total,
        matched_genes=matched,
        unmatched_genes=unmatched,
        coverage_ratio=round(matched / max(1, total), 4),
    )
    return token_ids, report


if __name__ == "__main__":
    mock_base_vocab = {"<PAD>": 0, "<MASK>": 1, "<START>": 2, "CD3D": 10, "CD3E": 11, "MS4A1": 12}
    sample_cell = {"CD3D": 4.2, "MS4A1": 0.0, "CD3E": 5.1, "NOVEL_GENE": 2.0}
    tokens, rep = align_cell_to_base_vocab(sample_cell, mock_base_vocab)
    print("Aligned token IDs:", tokens)
    print("Alignment report:", rep)
