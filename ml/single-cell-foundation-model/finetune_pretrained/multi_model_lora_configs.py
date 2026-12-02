"""Phase 3: Verified GPU-aware 4-bit QLoRA presets for ESM-2, DNABERT-2, and Geneformer."""

from __future__ import annotations

from dataclasses import dataclass

from step1_choose_base_model import ALLOWED_LICENSES
from step2_memory_planner import MemoryPlan, estimate_qlora_vram_gb


@dataclass
class MultiModelLoRAPreset:
    preset_id: str
    repo_id: str
    modality: str
    license: str
    params_billions: float
    target_modules: tuple[str, ...]
    lora_r: int
    lora_alpha: int
    learning_rate: float
    max_seq_len: int
    micro_batch_size: int
    grad_accum_steps: int


VERIFIED_LORA_PRESETS: dict[str, MultiModelLoRAPreset] = {
    "esm2_35m": MultiModelLoRAPreset(
        preset_id="esm2_35m",
        repo_id="facebook/esm2_t12_35M_UR50D",
        modality="protein",
        license="mit",
        params_billions=0.035,
        target_modules=("query", "key", "value"),
        lora_r=16,
        lora_alpha=32,
        learning_rate=3e-4,
        max_seq_len=1024,
        micro_batch_size=8,
        grad_accum_steps=4,
    ),
    "esm2_650m": MultiModelLoRAPreset(
        preset_id="esm2_650m",
        repo_id="facebook/esm2_t33_650M_UR50D",
        modality="protein",
        license="mit",
        params_billions=0.65,
        target_modules=("query", "key", "value"),
        lora_r=16,
        lora_alpha=32,
        learning_rate=2e-4,
        max_seq_len=1024,
        micro_batch_size=4,
        grad_accum_steps=8,
    ),
    "dnabert2_117m": MultiModelLoRAPreset(
        preset_id="dnabert2_117m",
        repo_id="zhihan1996/DNABERT-2-117M",
        modality="dna",
        license="apache-2.0",
        params_billions=0.117,
        target_modules=("Wqkv",),
        lora_r=16,
        lora_alpha=32,
        learning_rate=2e-4,
        max_seq_len=512,
        micro_batch_size=8,
        grad_accum_steps=4,
    ),
    "geneformer": MultiModelLoRAPreset(
        preset_id="geneformer",
        repo_id="ctheodoris/Geneformer",
        modality="single_cell",
        license="apache-2.0",
        params_billions=0.0103,
        target_modules=("query", "key", "value"),
        lora_r=16,
        lora_alpha=32,
        learning_rate=2e-4,
        max_seq_len=2048,
        micro_batch_size=4,
        grad_accum_steps=8,
    ),
}


def validate_preset_for_gpu(preset_id: str, gpu_vram_gb: float = 15.0) -> tuple[MultiModelLoRAPreset, MemoryPlan]:
    if preset_id not in VERIFIED_LORA_PRESETS:
        raise KeyError(f"Unknown preset '{preset_id}'. Available: {sorted(VERIFIED_LORA_PRESETS)}")
    preset = VERIFIED_LORA_PRESETS[preset_id]
    if preset.license.lower() not in ALLOWED_LICENSES:
        raise ValueError(f"Preset '{preset_id}' has disallowed license '{preset.license}'")
    plan = estimate_qlora_vram_gb(
        params_billions=preset.params_billions,
        gpu_vram_gb=gpu_vram_gb,
        batch_size=preset.micro_batch_size,
        seq_len=preset.max_seq_len,
        gradient_checkpointing=True,
    )
    return preset, plan


if __name__ == "__main__":
    for pid in VERIFIED_LORA_PRESETS:
        preset, plan = validate_preset_for_gpu(pid, gpu_vram_gb=15.0)
        print(
            f"[{preset.modality:11s}] {preset.repo_id:34s} | {preset.license:10s} "
            f"| est_vram={plan.total_estimated_gb:.2f}GB | fits_15GB={plan.fits_gpu}"
        )
