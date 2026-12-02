"""Phase 3: Lightweight JSONL Experiment Tracker for biological foundation model fine-tuning.

Records hyperparameters, dataset checksums, held-out evaluation metrics, subgroup fairness gaps,
and adapter SHA-256 hashes. Never marks a run as 'completed' without recorded evaluation metrics.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path


@dataclass
class ExperimentRun:
    run_id: str
    timestamp_utc: str
    model_repo: str
    modality: str  # "single_cell" | "protein" | "dna" | "multi_cell"
    license: str
    status: str  # "planned" | "completed" | "failed"
    hyperparameters: dict = field(default_factory=dict)
    dataset_name: str = ""
    dataset_sha256: str = ""
    metrics: dict[str, float] = field(default_factory=dict)
    fairness_max_gap: float | None = None
    adapter_sha256: str | None = None
    notes: str = ""


class ExperimentTracker:
    def __init__(self, log_path: str | Path = "runs/experiments.jsonl"):
        self.log_path = Path(log_path)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def make_run_id(model_repo: str) -> str:
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        slug = hashlib.sha256(f"{model_repo}:{ts}".encode("utf-8")).hexdigest()[:8]
        return f"run_{ts}_{slug}"

    def log_run(self, run: ExperimentRun) -> ExperimentRun:
        if run.status not in {"planned", "completed", "failed"}:
            raise ValueError(f"Invalid run status: '{run.status}'")
        if run.status == "completed" and not run.metrics:
            raise ValueError("Cannot log a 'completed' run without actual evaluation metrics.")
        with self.log_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(asdict(run), sort_keys=True) + "\n")
        return run

    def list_runs(self, modality: str | None = None) -> list[dict]:
        if not self.log_path.exists():
            return []
        rows = [
            json.loads(line)
            for line in self.log_path.read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
        if modality:
            rows = [r for r in rows if r.get("modality") == modality]
        return rows

    def leaderboard(self, metric_key: str = "macro_f1", modality: str | None = None) -> list[dict]:
        completed = [
            r
            for r in self.list_runs(modality=modality)
            if r.get("status") == "completed" and metric_key in r.get("metrics", {})
        ]
        return sorted(completed, key=lambda r: float(r["metrics"][metric_key]), reverse=True)
