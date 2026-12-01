"""Step 6: Two-stage fine-tuning for human cell-type classification."""

import json
import torch
import torch.nn as nn
from sklearn.metrics import f1_score
from torch.utils.data import DataLoader

from step3_tokenize import SingleCellDataset, pad_collate_fn
from step4_model import SingleCellTransformer


class CellTypeClassifier(nn.Module):
    def __init__(self, encoder: SingleCellTransformer, num_classes: int, dropout: float = 0.2):
        super().__init__()
        self.encoder = encoder
        self.head = nn.Sequential(
            nn.Dropout(dropout),
            nn.Linear(encoder.d_model, num_classes),
        )

    def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor) -> torch.Tensor:
        hidden = self.encoder.encode(input_ids, attention_mask)
        cell_repr = hidden[:, 0, :]  # <START> token summarizes the cell
        return self.head(cell_repr)


def filter_valid(data: dict) -> tuple[list[list[int]], list[int]]:
    seqs, labels = [], []
    for s, y in zip(data["sequences"], data["labels"]):
        if y >= 0:
            seqs.append(s)
            labels.append(y)
    return seqs, labels


@torch.no_grad()
def eval_classifier(model, loader, device, use_amp: bool) -> tuple[float, float]:
    model.eval()
    loss_fn = nn.CrossEntropyLoss()
    total_loss, preds, trues = 0.0, [], []

    for batch in loader:
        input_ids = batch["input_ids"].to(device)
        attn_mask = batch["attention_mask"].to(device)
        labels = batch["labels"].to(device)

        with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
            logits = model(input_ids, attn_mask)
            loss = loss_fn(logits, labels)

        total_loss += loss.item()
        preds.extend(logits.argmax(dim=-1).cpu().tolist())
        trues.extend(labels.cpu().tolist())

    macro_f1 = f1_score(trues, preds, average="macro", zero_division=0)
    return total_loss / max(1, len(loader)), macro_f1


def train_stage(
    model,
    train_loader,
    val_loader,
    optimizer,
    device,
    use_amp: bool,
    epochs: int,
    stage_name: str,
    best_f1: float,
) -> float:
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    loss_fn = nn.CrossEntropyLoss()

    for epoch in range(1, epochs + 1):
        model.train()
        for batch in train_loader:
            input_ids = batch["input_ids"].to(device)
            attn_mask = batch["attention_mask"].to(device)
            labels = batch["labels"].to(device)

            optimizer.zero_grad(set_to_none=True)
            with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
                logits = model(input_ids, attn_mask)
                loss = loss_fn(logits, labels)

            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer)
            scaler.update()

        val_loss, val_f1 = eval_classifier(model, val_loader, device, use_amp)
        print(f"[{stage_name}] Epoch {epoch:02d} | val_loss={val_loss:.4f} | val_macro_f1={val_f1:.4f}")

        if val_f1 > best_f1:
            best_f1 = val_f1
            torch.save(model.state_dict(), "checkpoints/best_classifier.pt")
            print("  -> Saved new best classifier!")

    return best_f1


def finetune() -> None:
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"

    with open("gene_vocab.json") as f:
        vocab = json.load(f)
    with open("label_map.json") as f:
        label2id = json.load(f)

    train_seqs, train_labels = filter_valid(torch.load("train_tokens.pt", weights_only=True))
    val_seqs, val_labels = filter_valid(torch.load("val_tokens.pt", weights_only=True))

    train_loader = DataLoader(
        SingleCellDataset(train_seqs, train_labels),
        batch_size=8,
        shuffle=True,
        collate_fn=pad_collate_fn,
    )
    val_loader = DataLoader(
        SingleCellDataset(val_seqs, val_labels),
        batch_size=8,
        shuffle=False,
        collate_fn=pad_collate_fn,
    )

    encoder = SingleCellTransformer(vocab_size=len(vocab), d_model=512, n_layers=6, n_heads=8)
    encoder.load_state_dict(
        torch.load("checkpoints/best_pretrained.pt", map_location="cpu", weights_only=True)
    )
    model = CellTypeClassifier(encoder, num_classes=len(label2id)).to(device)

    best_f1 = -1.0

    # Stage 1: Freeze encoder, train head only
    for p in model.encoder.parameters():
        p.requires_grad = False
    opt_stage1 = torch.optim.AdamW(model.head.parameters(), lr=1e-3, weight_decay=0.01)
    best_f1 = train_stage(
        model, train_loader, val_loader, opt_stage1, device, use_amp, 3, "Stage 1 (Frozen)", best_f1
    )

    # Stage 2: Unfreeze encoder, fine-tune gently with low LR
    for p in model.encoder.parameters():
        p.requires_grad = True
    opt_stage2 = torch.optim.AdamW(
        [
            {"params": model.encoder.parameters(), "lr": 2e-5},
            {"params": model.head.parameters(), "lr": 1e-4},
        ],
        weight_decay=0.01,
    )
    best_f1 = train_stage(
        model, train_loader, val_loader, opt_stage2, device, use_amp, 5, "Stage 2 (Unfrozen)", best_f1
    )
    print(f"Fine-tuning complete. Best val macro-F1: {best_f1:.4f}")


if __name__ == "__main__":
    finetune()
