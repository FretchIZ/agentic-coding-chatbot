"""Unit and HTTP integration tests for multi-cell healthy human tissue modeling and safety."""

import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent.parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from biology_api_server import create_server, educational_marker_predictor
from multicell.multicell_safety import MultiCellRequest, run_multicell_inference
from step8_safety_gateway import SafetyAndTransparencyGateway


class TestMultiCellSafety(unittest.TestCase):
    def test_aggregates_healthy_tissue_composition(self):
        with tempfile.TemporaryDirectory() as tmp:
            gw = SafetyAndTransparencyGateway(
                vocab={"CD3D", "CD3E", "MS4A1", "CD79A", "LYZ", "S100A8"}, log_dir=tmp
            )
            req = MultiCellRequest(
                user_id="student_mc",
                role="student",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                tissue="peripheral blood",
                cells=[
                    {"CD3D": 4.2, "CD3E": 3.5},
                    {"CD3D": 3.9, "CD3E": 3.2},
                    {"MS4A1": 4.5, "CD79A": 3.8},
                    {"LYZ": 4.8, "S100A8": 4.1},
                ],
            )
            res = run_multicell_inference(req, gw, educational_marker_predictor)
            self.assertEqual(res["status"], "approved")
            self.assertEqual(res["n_cells"], 4)
            self.assertEqual(res["approved_cells"], 4)
            self.assertEqual(res["composition"]["T cell"]["count"], 2)
            self.assertAlmostEqual(res["composition"]["T cell"]["proportion"], 0.5)
            self.assertEqual(res["composition"]["B cell"]["count"], 1)
            self.assertEqual(res["composition"]["Monocyte"]["count"], 1)

    def test_rejects_batch_with_out_of_scope_or_invalid_cell(self):
        with tempfile.TemporaryDirectory() as tmp:
            gw = SafetyAndTransparencyGateway(vocab={"CD3D", "MS4A1"}, log_dir=tmp)
            req = MultiCellRequest(
                user_id="student_mc",
                role="student",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="infected",
                deidentified=True,
                tissue="lung",
                cells=[{"CD3D": 3.0}],
                notes="pathogen cohort",
            )
            res = run_multicell_inference(req, gw, educational_marker_predictor)
            self.assertEqual(res["status"], "rejected")
            self.assertEqual(res["rejected_cells"], 1)

    def test_flags_batch_when_too_many_cells_low_confidence(self):
        with tempfile.TemporaryDirectory() as tmp:
            gw = SafetyAndTransparencyGateway(vocab={"CD3D", "MS4A1", "LYZ"}, log_dir=tmp)
            req = MultiCellRequest(
                user_id="student_mc",
                role="student",
                task="cell_type_classification",
                organism="Homo sapiens",
                disease="normal",
                deidentified=True,
                tissue="peripheral blood",
                cells=[
                    {"CD3D": 0.1, "MS4A1": 0.1, "LYZ": 0.1},
                    {"CD3D": 0.1, "MS4A1": 0.1, "LYZ": 0.1},
                ],
            )
            res = run_multicell_inference(req, gw, educational_marker_predictor, max_flagged_ratio=0.30)
            self.assertEqual(res["status"], "flagged_for_human_review")
            self.assertEqual(res["flagged_cells"], 2)


class TestMultiCellHTTPAPI(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.server = create_server(host="127.0.0.1", port=0, log_dir=self.tmp.name)
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.tmp.cleanup()

    def test_predict_multicell_endpoint(self):
        url = f"http://127.0.0.1:{self.port}/api/predict-multicell"
        payload = {
            "user_id": "student_01",
            "role": "student",
            "task": "cell_type_classification",
            "organism": "Homo sapiens",
            "disease": "normal",
            "deidentified": True,
            "tissue": "peripheral blood",
            "cells": [
                {"CD3D": 4.2, "CD3E": 3.5},
                {"MS4A1": 4.1, "CD79A": 3.7},
            ],
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as resp:
            self.assertEqual(resp.status, 200)
            data = json.loads(resp.read().decode("utf-8"))
        self.assertEqual(data["status"], "approved")
        self.assertEqual(data["n_cells"], 2)
        self.assertIn("T cell", data["composition"])
        self.assertIn("B cell", data["composition"])


if __name__ == "__main__":
    unittest.main()
