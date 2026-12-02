"""Unit tests for Phase 3 ExperimentTracker and multi-model QLoRA presets."""

import sys
import tempfile
import unittest
from pathlib import Path

FINETUNE_DIR = Path(__file__).resolve().parent.parent / "finetune_pretrained"
if str(FINETUNE_DIR) not in sys.path:
    sys.path.insert(0, str(FINETUNE_DIR))

from experiment_tracker import ExperimentRun, ExperimentTracker
from multi_model_lora_configs import VERIFIED_LORA_PRESETS, validate_preset_for_gpu


class TestPhase3ExperimentTracker(unittest.TestCase):
    def test_rejects_completed_run_without_metrics(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker = ExperimentTracker(Path(tmp) / "experiments.jsonl")
            bad = ExperimentRun(
                run_id=tracker.make_run_id("facebook/esm2_t12_35M_UR50D"),
                timestamp_utc="2026-12-02T00:00:00Z",
                model_repo="facebook/esm2_t12_35M_UR50D",
                modality="protein",
                license="mit",
                status="completed",
                metrics={},
            )
            with self.assertRaises(ValueError):
                tracker.log_run(bad)

    def test_logs_runs_and_ranks_leaderboard(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker = ExperimentTracker(Path(tmp) / "experiments.jsonl")
            tracker.log_run(
                ExperimentRun(
                    run_id="run_1",
                    timestamp_utc="2026-12-02T00:00:00Z",
                    model_repo="facebook/esm2_t12_35M_UR50D",
                    modality="protein",
                    license="mit",
                    status="completed",
                    metrics={"macro_f1": 0.78},
                )
            )
            tracker.log_run(
                ExperimentRun(
                    run_id="run_2",
                    timestamp_utc="2026-12-02T00:05:00Z",
                    model_repo="facebook/esm2_t33_650M_UR50D",
                    modality="protein",
                    license="mit",
                    status="completed",
                    metrics={"macro_f1": 0.86},
                )
            )
            board = tracker.leaderboard(metric_key="macro_f1", modality="protein")
            self.assertEqual(len(board), 2)
            self.assertEqual(board[0]["run_id"], "run_2")

    def test_all_verified_lora_presets_fit_15gb_t4(self):
        for pid in VERIFIED_LORA_PRESETS:
            preset, plan = validate_preset_for_gpu(pid, gpu_vram_gb=15.0)
            self.assertTrue(plan.fits_gpu, f"{preset.repo_id} exceeded 15GB VRAM: {plan.total_estimated_gb}GB")


if __name__ == "__main__":
    unittest.main()
