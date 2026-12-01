"""Unit tests for Step 1 dataset scope checklist and Step 8 safety/transparency gateway."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent.parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from step1_dataset_checklist import DatasetCandidate, validate_dataset
from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway


class TestStep1DatasetChecklist(unittest.TestCase):
    def test_approves_open_license_healthy_human_dataset(self):
        ds = DatasetCandidate(
            name="Tabula Sapiens",
            source="CZ CELLxGENE",
            license="CC-BY-4.0",
            organism="Homo sapiens",
            disease_filter="normal",
            deidentified=True,
            has_donor_ids=True,
            notes="Healthy adult multi-tissue atlas",
        )
        ok, issues = validate_dataset(ds)
        self.assertTrue(ok)
        self.assertEqual(issues, [])

    def test_rejects_disallowed_license_and_non_human_and_excluded_terms(self):
        ds = DatasetCandidate(
            name="Infected Mouse Cohort",
            source="Unknown",
            license="All-Rights-Reserved",
            organism="Mus musculus",
            disease_filter="infected",
            deidentified=False,
            has_donor_ids=False,
            notes="pathogen and toxin exposure",
        )
        ok, issues = validate_dataset(ds)
        self.assertFalse(ok)
        self.assertGreaterEqual(len(issues), 5)


class TestStep8SafetyGateway(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.gateway = SafetyAndTransparencyGateway(
            vocab={"CD3D", "CD3E", "MS4A1", "LYZ", "NKG7"},
            log_dir=self.tmp.name,
            min_confidence=0.60,
            max_unknown_gene_ratio=0.50,
        )

    def tearDown(self):
        self.tmp.cleanup()

    def test_approved_request_logs_audit_entry(self):
        req = InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"CD3D": 3.2, "CD3E": 2.4},
        )
        resp = self.gateway.run_inference(req, lambda _: ("T cell", 0.91))
        self.assertEqual(resp.status, "approved")
        self.assertEqual(resp.prediction, "T cell")
        self.assertEqual(resp.reasons, [])

        audit_lines = Path(self.tmp.name, "usage_audit.jsonl").read_text().strip().splitlines()
        self.assertEqual(len(audit_lines), 1)
        record = json.loads(audit_lines[0])
        self.assertEqual(record["status"], "approved")
        self.assertEqual(record["user_id"], "student_01")

    def test_blocks_unauthorized_role_and_disallowed_task(self):
        req = InferenceRequest(
            user_id="anon",
            role="guest",
            task="sequence_design",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"CD3D": 1.0},
        )
        resp = self.gateway.run_inference(req, lambda _: ("T cell", 0.95))
        self.assertEqual(resp.status, "rejected")
        self.assertIsNone(resp.prediction)

    def test_blocks_pathogen_or_non_deidentified_metadata(self):
        req = InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="infected",
            deidentified=False,
            gene_expression={"CD3D": 1.0},
            notes="viral challenge",
        )
        resp = self.gateway.run_inference(req, lambda _: ("T cell", 0.95))
        self.assertEqual(resp.status, "rejected")
        self.assertTrue(any("Out-of-scope tissue state" in r for r in resp.reasons))
        self.assertTrue(any("de-identified" in r for r in resp.reasons))

    def test_blocks_invalid_input_values(self):
        req = InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"CD3D": float("nan")},
        )
        resp = self.gateway.run_inference(req, lambda _: ("T cell", 0.95))
        self.assertEqual(resp.status, "rejected")
        self.assertTrue(any("Out-of-range" in r for r in resp.reasons))

    def test_flags_low_confidence_for_human_review_and_withholds_prediction(self):
        req = InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"CD3D": 0.4, "UNKNOWN1": 1.2, "UNKNOWN2": 1.5},
        )
        resp = self.gateway.run_inference(req, lambda _: ("Monocyte", 0.42))
        self.assertEqual(resp.status, "flagged_for_human_review")
        self.assertIsNone(resp.prediction)
        self.assertEqual(len(resp.reasons), 2)

        queue_lines = Path(self.tmp.name, "human_review_queue.jsonl").read_text().strip().splitlines()
        self.assertEqual(len(queue_lines), 1)
        queued = json.loads(queue_lines[0])
        self.assertEqual(queued["review_status"], "pending")
        self.assertEqual(queued["candidate_prediction"], "Monocyte")


if __name__ == "__main__":
    unittest.main()
