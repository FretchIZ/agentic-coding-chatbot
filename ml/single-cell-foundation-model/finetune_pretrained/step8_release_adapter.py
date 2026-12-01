"""Track B — Step 8: Save, version, and package ONLY LoRA adapter weights with license & scope notes."""

from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

FORBIDDEN_FULL_WEIGHT_FILES = {"pytorch_model.bin", "model.safetensors"}
ALLOWED_ADAPTER_FILES = {
    "adapter_config.json",
    "adapter_model.safetensors",
    "adapter_model.bin",
    "label_map.json",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def package_adapter_release(
    adapter_source_dir: str | Path,
    release_root: str | Path,
    version: str,
    base_model_repo: str,
    base_model_license: str,
    dataset_attribution: str,
    scope_policy_path: str | Path,
) -> Path:
    """Create a versioned, checksummed release bundle containing ONLY adapter weights + governance docs."""
    src = Path(adapter_source_dir)
    if not src.is_dir():
        raise FileNotFoundError(f"Adapter directory not found: {src}")

    # Refuse to bundle full base-model weights
    for bad in FORBIDDEN_FULL_WEIGHT_FILES:
        if (src / bad).exists():
            raise ValueError(
                f"Refusing to package full base-model weights ('{bad}'). Share adapter weights only."
            )

    release_dir = Path(release_root) / f"adapter-v{version}"
    release_dir.mkdir(parents=True, exist_ok=True)

    copied_files: dict[str, str] = {}
    for fname in sorted(ALLOWED_ADAPTER_FILES):
        fpath = src / fname
        if fpath.exists():
            dst = release_dir / fname
            shutil.copy2(fpath, dst)
            copied_files[fname] = sha256_file(dst)

    if not any(k.startswith("adapter_model.") for k in copied_files):
        raise ValueError("No adapter_model.* weight file found in adapter_source_dir.")

    # Copy one-page scope policy
    scope_src = Path(scope_policy_path)
    if scope_src.exists():
        scope_dst = release_dir / "SCOPE_POLICY.md"
        shutil.copy2(scope_src, scope_dst)
        copied_files["SCOPE_POLICY.md"] = sha256_file(scope_dst)

    # Write license & attribution notice
    license_note = (
        f"Base Model: {base_model_repo}\n"
        f"Base Model License: {base_model_license}\n"
        f"Fine-Tuning Dataset Attribution: {dataset_attribution}\n"
        f"Adapter Release Version: v{version}\n"
        "Intended Use: Educational human single-cell cell-type classification only.\n"
        "Forbidden Uses: Pathogen design/enhancement, toxin production, or clinical diagnosis.\n"
    )
    lic_path = release_dir / "LICENSE_AND_INTENDED_USE.txt"
    lic_path.write_text(license_note, encoding="utf-8")
    copied_files["LICENSE_AND_INTENDED_USE.txt"] = sha256_file(lic_path)

    # Write transparent release manifest with SHA-256 checksums
    manifest = {
        "version": version,
        "created_utc": datetime.now(timezone.utc).isoformat(),
        "base_model_repo": base_model_repo,
        "base_model_license": base_model_license,
        "dataset_attribution": dataset_attribution,
        "adapter_only": True,
        "sha256_checksums": copied_files,
    }
    (release_dir / "release_manifest.json").write_text(
        json.dumps(manifest, indent=2, sort_keys=True), encoding="utf-8"
    )
    return release_dir
