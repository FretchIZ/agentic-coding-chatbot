"""Step 4: 20-50M parameter Transformer encoder with mixed precision and gradient accumulation."""

import json
import torch
import torch.nn as nn

PAD_ID = 0


class SingleCellTransformer(nn.Module):
    def __init__(
        self,
        vocab_size: int,
        d_model: int = 512,
        n_layers: int = 6,
        n_heads: int = 8,
        d_ff: int = 2048,
        max_len: int = 2048,
        dropout: float = 0.1,
    ):
        super().__init__()
        self.d_model = d_model
        self.token_emb = nn.Embedding(vocab_size, d_model, padding_idx=PAD_ID)
        self.pos_emb = nn.Embedding(max_len, d_model)
        self.emb_drop = nn.Dropout(dropout)

        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=n_heads,
            dim_feedforward=d_ff,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.encoder = nn.TransformerEncoder(encoder_layer, num_layers=n_layers)
        self.final_norm = nn.LayerNorm(d_model)

        self.mlm_head = nn.Linear(d_model, vocab_size, bias=False)
        self.mlm_head.weight = self.token_emb.weight  # weight tying

    def encode(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        bsz, seq_len = input_ids.shape
        positions = torch.arange(seq_len, device=input_ids.device).unsqueeze(0).expand(bsz, seq_len)

        x = self.emb_drop(self.token_emb(input_ids) + self.pos_emb(positions))
        pad_mask = attention_mask == 0
        x = self.encoder(x, src_key_padding_mask=pad_mask)
        return self.final_norm(x)

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        hidden = self.encode(input_ids, attention_mask)
        return self.mlm_head(hidden)


def count_parameters(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters() if p.requires_grad)


def demo_amp_and_grad_accum() -> None:
    with open("gene_vocab.json") as f:
        vocab = json.load(f)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"

    model = SingleCellTransformer(vocab_size=len(vocab), d_model=512, n_layers=6, n_heads=8).to(device)
    print(f"Device: {device} | Trainable params: {count_parameters(model):,}")

    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-4, weight_decay=0.01)
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    loss_fn = nn.CrossEntropyLoss(ignore_index=-100)

    accum_steps = 4
    optimizer.zero_grad(set_to_none=True)

    for _ in range(accum_steps):
        input_ids = torch.randint(4, len(vocab), (4, 128), device=device)
        attention_mask = torch.ones_like(input_ids)
        targets = torch.full_like(input_ids, -100)
        targets[:, :10] = input_ids[:, :10]

        with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
            logits = model(input_ids, attention_mask)
            loss = loss_fn(logits.view(-1, logits.size(-1)), targets.view(-1)) / accum_steps

        scaler.scale(loss).backward()

    scaler.unscale_(optimizer)
    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
    scaler.step(optimizer)
    scaler.update()
    optimizer.zero_grad(set_to_none=True)
    print("AMP + Gradient Accumulation step succeeded!")


if __name__ == "__main__":
    demo_amp_and_grad_accum()
