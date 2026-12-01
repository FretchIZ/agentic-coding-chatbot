"""Track B — Step 2: Memory planner for fitting up to 3B-param models on a ~15 GB GPU."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass
class MemoryPlan:
    base_weights_gb: float
    lora_and_optimizer_gb: float
    activations_gb: float
    cuda_overhead_gb: float
    total_estimated_gb: float
    fits_gpu: bool


def estimate_qlora_vram_gb(
    params_billions: float,
    gpu_vram_gb: float = 15.0,
    quant_bits: int = 4,
    lora_trainable_ratio: float = 0.01,
    batch_size: int = 2,
    seq_len: int = 2048,
    gradient_checkpointing: bool = True,
) -> MemoryPlan:
    """Estimate peak VRAM for 4-bit QLoRA + mixed precision + gradient checkpointing."""
    # Base model weights: 4-bit (~0.5 bytes/param) + small quantization constants (~0.05 B/param)
    bytes_per_param = (quant_bits / 8.0) + (0.05 if quant_bits == 4 else 0.0)
    base_weights_gb = (params_billions * 1e9 * bytes_per_param) / (1024**3)

    # Trainable LoRA params (FP16/BF16 weights + grads + 8-bit/32-bit Adam states ~ 12 bytes/param)
    lora_params = params_billions * 1e9 * lora_trainable_ratio
    lora_and_optimizer_gb = (lora_params * 12.0) / (1024**3)

    # Activation memory scales with batch_size * seq_len; gradient checkpointing cuts it ~5x
    raw_act_gb = 0.9 * batch_size * (seq_len / 1024.0) * max(1.0, params_billions / 1.5)
    activations_gb = raw_act_gb * (0.25 if gradient_checkpointing else 1.0)

    cuda_overhead_gb = 1.2
    total = base_weights_gb + lora_and_optimizer_gb + activations_gb + cuda_overhead_gb
    return MemoryPlan(
        base_weights_gb=round(base_weights_gb, 2),
        lora_and_optimizer_gb=round(lora_and_optimizer_gb, 2),
        activations_gb=round(activations_gb, 2),
        cuda_overhead_gb=cuda_overhead_gb,
        total_estimated_gb=round(total, 2),
        fits_gpu=total <= (gpu_vram_gb - 1.0),  # leave 1 GB safety headroom
    )


def get_recommended_qlora_config() -> dict:
    """Return practical 4-bit + LoRA settings for a single 15 GB GPU (e.g., Colab T4)."""
    return {
        "load_in_4bit": True,
        "bnb_4bit_quant_type": "nf4",
        "bnb_4bit_use_double_quant": True,
        "bnb_4bit_compute_dtype": "float16",
        "gradient_checkpointing": True,
        "lora_r": 16,
        "lora_alpha": 32,
        "lora_dropout": 0.05,
        "micro_batch_size": 2,
        "grad_accum_steps": 16,  # effective batch size = 32
    }


if __name__ == "__main__":
    for size_b in (0.1, 1.0, 3.0):
        plan = estimate_qlora_vram_gb(params_billions=size_b, gpu_vram_gb=15.0)
        status = "FITS 15GB GPU" if plan.fits_gpu else "TOO LARGE"
        print(
            f"{size_b:3.1f}B model (4-bit QLoRA + grad ckpt) -> "
            f"est={plan.total_estimated_gb:.2f} GB [{status}] "
            f"(weights={plan.base_weights_gb}G, lora/opt={plan.lora_and_optimizer_gb}G, act={plan.activations_gb}G)"
        )
