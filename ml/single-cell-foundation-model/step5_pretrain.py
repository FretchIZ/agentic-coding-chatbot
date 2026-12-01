"""Step 5: Self-supervised masked gene modeling with warm-up/cosine decay, checkpoints, and early stopping."""

import json
import math
import os
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

from step3_tokenize import MASK_ID, SingleCellDataset, pad_collate_fn
from step4_model import SingleCellTransformer


def mask_gene_tokens(
    input_ids: torch.Tensor, vocab_size: int, mask_prob: float = 0.15
) -> tuple[torch.Tensor, torch.Tensor]:
    """Mask 15% of gene tokens (IDs >= 4) using BERT 80/10/10 replacement."""
    masked = input_ids.clone()
    labels = torch.full_like(input_ids, -100)

    can_mask = input_ids >= 4
    rand = torch.rand_like(input_ids, dtype=torch.float)
    mask_positions = (rand < mask_prob) & can_mask
    labels[mask_positions] = input_ids[mask_positions]

    sub_rand = torch.rand_like(input_ids, dtype=torch.float)
    replace_mask = mask_positions & (sub_rand < 0.8)
    replace_rand = mask_positions & (sub_rand >= 0.8) & (sub_rand < 0.9)

    masked[replace_mask] = MASK_ID
    random_genes = torch.randint(4, vocab_size, input_ids.shape, device=input_ids.device)
    masked[replace_rand] = random_genes[replace_rand]
    return masked, labels


def build_warmup_cosine_scheduler(optimizer, total_steps: int, warmup_ratio: float = 0.1):
    warmup_steps = max(1, int(total_steps * warmup_ratio))

    def lr_lambda(step: int) -> float:
        if step < warmup_steps:
            return float(step + 1) / float(warmup_steps)
        progress = (step - warmup_steps) / max(1, total_steps - warmup_steps)
        return 0.5 * (1.0 + math.cos(math.pi * progress))

    return torch.optim.lr_scheduler.LambdaLR(optimizer, lr_lambda)


@torch.no_grad()
def evaluate_mlm(model, val_loader, vocab_size: int, device, use_amp: bool) -> float:
    model.eval()
    loss_fn = nn.CrossEntropyLoss(ignore_index=-100)
    total_loss, n_batches = 0.0, 0

    for batch in val_loader:
        input_ids = batch["input_ids"].to(device)
        attn_mask = batch["attention_mask"].to(device)
        masked_ids, targets = mask_gene_tokens(input_ids, vocab_size)
        if (targets != -100).sum() == 0:
            continue

        with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
            logits = model(masked_ids, attn_mask)
            loss = loss_fn(logits.view(-1, vocab_size), targets.view(-1))
        total_loss += loss.item()
        n_batches += 1

    return total_loss / max(1, n_batches)


def pretrain() -> None:
    os.makedirs("checkpoints", exist_ok=True)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    use_amp = device.type == "cuda"

    with open("gene_vocab.json") as f:
        vocab = json.load(f)
    vocab_size = len(vocab)

    train_data = torch.load("train_tokens.pt", weights_only=True)
    val_data = torch.load("val_tokens.pt", weights_only=True)

    train_loader = DataLoader(
        SingleCellDataset(train_data["sequences"]),
        batch_size=8,
        shuffle=True,
        collate_fn=pad_collate_fn,
    )
    val_loader = DataLoader(
        SingleCellDataset(val_data["sequences"]),
        batch_size=8,
        shuffle=False,
        collate_fn=pad_collate_fn,
    )

    model = SingleCellTransformer(vocab_size=vocab_size, d_model=512, n_layers=6, n_heads=8).to(device)
    epochs, accum_steps, patience = 10, 4, 3

    optimizer = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=0.01)
    total_opt_steps = max(1, (len(train_loader) // accum_steps) * epochs)
    scheduler = build_warmup_cosine_scheduler(optimizer, total_opt_steps)
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp)
    loss_fn = nn.CrossEntropyLoss(ignore_index=-100)

    best_val_loss = float("inf")
    no_improve = 0

    for epoch in range(1, epochs + 1):
        model.train()
        optimizer.zero_grad(set_to_none=True)
        train_loss, n_steps = 0.0, 0

        for step, batch in enumerate(train_loader, start=1):
            input_ids = batch["input_ids"].to(device)
            attn_mask = batch["attention_mask"].to(device)
            masked_ids, targets = mask_gene_tokens(input_ids, vocab_size)
            if (targets != -100).sum() == 0:
                continue

            with torch.amp.autocast(device_type=device.type, dtype=torch.float16, enabled=use_amp):
                logits = model(masked_ids, attn_mask)
                loss = loss_fn(logits.view(-1, vocab_size), targets.view(-1)) / accum_steps

            scaler.scale(loss).backward()
            train_loss += loss.item() * accum_steps
            n_steps += 1

            if step % accum_steps == 0 or step == len(train_loader):
                scaler.unscale_(optimizer)
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                scaler.step(optimizer)
                scaler.update()
                optimizer.zero_grad(set_to_none=True)
                scheduler.step()

        avg_train = train_loss / max(1, n_steps)
        avg_val = evaluate_mlm(model, val_loader, vocab_size, device, use_amp)
        lr_now = scheduler.get_last_lr()[0]
        print(f"Epoch {epoch:02d} | train_loss={avg_train:.4f} | val_loss={avg_val:.4f} | lr={lr_now:.2e}")

        torch.save(
            {
                "epoch": epoch,
                "model_state": model.state_dict(),
                "optimizer_state": optimizer.state_dict(),
                "val_loss": avg_val,
            },
            "checkpoints/last.pt",
        )

        if avg_val < best_val_loss:
            best_val_loss = avg_val
            no_improve = 0
            torch.save(model.state_dict(), "checkpoints/best_pretrained.pt")
            print("  -> Saved new best pretrained checkpoint!")
        else:
            no_improve += 1
            if no_improve >= patience:
                print(f"Early stopping triggered after {patience} epochs without improvement.")
                break


if __name__ == "__main__":
    pretrain()
