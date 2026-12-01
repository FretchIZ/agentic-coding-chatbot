"""Unit tests for Track B (4-bit QLoRA pipeline) and human-in-the-loop review CLI."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent.parent
FINETUNE_DIR = MODULE_DIR / "finetune_pretrained"
for p in (MODULE_DIR, FINETUNE_DIR):
    if str(p) not in sys.path:
        sys.path.insert(0, str(p))

from review_cli import list_pending_reviews, record_review_decision
from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway
from step1_choose_base_model import PretrainedModelCandidate, evaluate_base_model
from step2_memory_planner import estimate_qlora_vram_gb
from step3_prepare_non_overlapping_data import verify_no_pretraining_overlap
from step4_align_vocabulary import align_cell_to_base_vocab
from step8_release_adapter import package_adapter_release


class TestTrackB(unittest.TestCase):
    def test_base_model_validator(self):
        good = PretrainedModelCandidate(
            repo_id="bowang-lab/scGPT",
            license="mit",
            params_millions=51.0,
            documented_training_scope="Healthy human CELLxGENE cells",
            public_gene_vocab=True,
            pretraining_datasets=["CELLxGENE-2023"],
        )
        ok, issues = evaluate_base_model(good)
        self.assertTrue(ok)
        self.assertEqual(issues, [])

        bad = PretrainedModelCandidate(
            repo_id="unknown/huge-model",
            license="non-commercial",
            params_millions=7000.0,
            documented_training_scope="",
            public_gene_vocab=False,
            pretraining_datasets=[],
        )
        ok, issues = evaluate_base_model(bad)
        self.assertFalse(ok)
        self.assertGreaterEqual(len(issues), 4)

    def test_qlora_memory_planner_fits_3b_on_15gb(self):
        plan_3b = estimate_qlora_vram_gb(params_billions=3.0, gpu_vram_gb=15.0)
        self.assertTrue(plan_3b.fits_gpu)
        self.assertLess(plan_3b.total_estimated_gb, 14.0)

        plan_30b = estimate_qlora_vram_gb(params_billions=30.0, gpu_vram_gb=15.0)
        self.assertFalse(plan_30b.fits_gpu)

    def test_pretraining_overlap_detection(self):
        ok, issues = verify_no_pretraining_overlap(
            "HCA-New-2025", {"CELLxGENE-2023"}, {"d1", "d2"}, {"d3", "d4"}
        )
        self.assertTrue(ok)
        self.assertEqual(issues, [])

        ok, issues = verify_no_pretraining_overlap(
            "CELLxGENE-2023", {"CELLxGENE-2023"}, {"d1", "d3"}, {"d3", "d4"}
        )
        self.assertFalse(ok)
        self.assertEqual(len(issues), 2)

    def test_vocabulary_alignment_and_ranking(self):
        base_vocab = {"<PAD>": 0, "<MASK>": 1, "<START>": 2, "CD3D": 10, "CD3E": 11, "MS4A1": 12}
        tokens, report = align_cell_to_base_vocab(
            {"CD3D": 2.0, "CD3E": 5.5, "MS4A1": 0.0, "UNKNOWN": 3.0},
            base_vocab,
        )
        self.assertEqual(tokens, [2, 11, 10])  # <START>, CD3E (5.5), CD3D (2.0)
        self.assertEqual(report.matched_genes, 3)
        self.assertEqual(report.unmatched_genes, 1)
        self.assertAlmostEqual(report.coverage_ratio, 0.75)

    def test_adapter_release_packaging_and_full_weight_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "best_adapter"
            src.mkdir()
            (src / "adapter_config.json").write_text('{"r": 16}', encoding="utf-8")
            (src / "adapter_model.safetensors").write_bytes(b"mock-adapter-weights")

            out = package_adapter_release(
                adapter_source_dir=src,
                release_root=Path(tmp) / "releases",
                version="1.0.0",
                base_model_repo="bowang-lab/scGPT",
                base_model_license="MIT",
                dataset_attribution="Tabula Sapiens (CC-BY-4.0)",
                scope_policy_path=MODULE_DIR / "SCOPE_POLICY.md",
            )
            manifest = json.loads((out / "release_manifest.json").read_text(encoding="utf-8"))
            self.assertTrue(manifest["adapter_only"])
            self.assertIn("adapter_model.safetensors", manifest["sha256_checksums"])
            self.assertIn("SCOPE_POLICY.md", manifest["sha256_checksums"])
            self.assertTrue((out / "LICENSE_AND_INTENDED_USE.txt").exists())

            # Guard: refuse if full base weights are present
            (src / "model.safetensors").write_bytes(b"full-base-weights")
            with self.assertRaises(ValueError):
                package_adapter_release(
                    adapter_source_dir=src,
                    release_root=Path(tmp) / "releases_bad",
                    version="1.0.1",
                    base_model_repo="bowang-lab/scGPT",
                    base_model_license="MIT",
                    dataset_attribution="Tabula Sapiens (CC-BY-4.0)",
                    scope_policy_path=MODULE_DIR / "SCOPE_POLICY.md",
                )


class TestHumanReviewCLI(unittest.TestCase):
    def test_end_to_end_flag_and_human_review_resolution(self):
        with tempfile.TemporaryDirectory() as tmp:
            gw = SafetyAndTransparencyGateway(vocab={"CD3D", "CD3E"}, log_dir=tmp)
            req = InferenceRequest(
                user_id="student_02",
                role="student",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                gene_expression={"CD3D": 0.3},
            )
            resp = gw.run_inference(req, lambda _: ("T cell", 0.41))
            self.assertEqual(resp.status, "flagged_for_human_review")

            queue_file = Path(tmp) / "human_review_queue.jsonl"
            decisions_file = Path(tmp) / "human_review_decisions.jsonl"
            pending = list_pending_reviews(queue_file)
            self.assertEqual(len(pending), 1)

            entry = record_review_decision(
                request_id=resp.request_id,
                reviewer_id="prof_reviewer_01",
                decision="approved",
                notes="Verified marker expression manually",
                queue_path=queue_file,
                decisions_log_path=decisions_file,
            )
            self.assertEqual(entry["decision"], "approved")
            self.assertEqual(len(list_pending_reviews(queue_file)), 0)


if __name__ == "__main__":
    unittest.main()
