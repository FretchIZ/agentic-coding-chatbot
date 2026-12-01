"""Hierarchical Multi-Cell Tissue Transformer for healthy human multi-cell analysis.

Level 1: Reuses SingleCellTransformer to encode each individual cell into a d_model vector.
Level 2: Permutation-invariant cross-cell Transformer models interactions across K cells
         from the same healthy human tissue sample, outputting context-aware cell-type
         logits and an attention-pooled tissue representation.
"""

from __future__ import annotations

import sys
from pathlib import Path

import torch
import torch.nn as nn

PARENT_DIR = Path(__file__).resolve().parent.parent
if str(PARENT_DIR) not in sys.path:
    sys.path.insert(0, str(PARENT_DIR))

from step4_model import SingleCellTransformer


class AttentionPool(nn.Module):
    """Permutation-invariant attention pooling over K cells in a tissue sample."""

    def __init__(self, d_model: int):
        super().__init__()
        self.score = nn.Linear(d_model, 1)

    def forward(self, cell_embs: torch.Tensor, cell_mask: torch.Tensor | None = None) -> torch.Tensor:
        # cell_embs: [batch, num_cells, d_model]
        weights = self.score(cell_embs).squeeze(-1)  # [batch, num_cells]
        if cell_mask is not None:
            weights = weights.masked_fill(cell_mask == 0, float("-inf"))
        attn = torch.softmax(weights, dim=-1).unsqueeze(-1)
        return (cell_embs * attn).sum(dim=1)  # [batch, d_model]


class MultiCellTissueTransformer(nn.Module):
    """Two-level Transformer for multi-cell healthy human tissue modeling (~15 GB GPU friendly)."""

    def __init__(
        self,
        cell_encoder: SingleCellTransformer,
        num_cell_types: int,
        num_tissues: int = 1,
        n_tissue_layers: int = 2,
        n_heads: int = 8,
        dropout: float = 0.1,
    ):
        super().__init__()
        self.cell_encoder = cell_encoder
        d_model = cell_encoder.d_model

        # Permutation-invariant cross-cell encoder (no positional encoding across cells)
        tissue_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=n_heads,
            dim_feedforward=d_model * 4,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.tissue_encoder = nn.TransformerEncoder(tissue_layer, num_layers=n_tissue_layers)
        self.tissue_norm = nn.LayerNorm(d_model)
        self.pool = AttentionPool(d_model)

        self.cell_type_head = nn.Sequential(nn.Dropout(dropout), nn.Linear(d_model, num_cell_types))
        self.tissue_head = nn.Sequential(nn.Dropout(dropout), nn.Linear(d_model, num_tissues))

    def forward(
        self,
        input_ids: torch.Tensor,
        attention_mask: torch.Tensor,
        cell_mask: torch.Tensor | None = None,
        chunk_size: int = 16,
    ) -> dict[str, torch.Tensor]:
        """Forward pass over [batch, num_cells, seq_len] with memory-safe cell chunking."""
        bsz, num_cells, seq_len = input_ids.shape
        flat_ids = input_ids.view(bsz * num_cells, seq_len)
        flat_mask = attention_mask.view(bsz * num_cells, seq_len)

        # Encode cells in chunks to stay within ~15 GB VRAM
        chunks = []
        for start in range(0, bsz * num_cells, chunk_size):
            end = start + chunk_size
            hidden = self.cell_encoder.encode(flat_ids[start:end], flat_mask[start:end])
            chunks.append(hidden[:, 0, :])  # <START> token summary per cell

        cell_embs = torch.cat(chunks, dim=0).view(bsz, num_cells, -1)
        pad_cells = (cell_mask == 0) if cell_mask is not None else None
        ctx_cells = self.tissue_norm(self.tissue_encoder(cell_embs, src_key_padding_mask=pad_cells))
        tissue_emb = self.pool(ctx_cells, cell_mask=cell_mask)

        return {
            "cell_type_logits": self.cell_type_head(ctx_cells),  # [batch, num_cells, num_cell_types]
            "tissue_logits": self.tissue_head(tissue_emb),       # [batch, num_tissues]
            "tissue_embedding": tissue_emb,                      # [batch, d_model]
        }
