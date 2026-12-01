"""End-to-end HTTP tests for the Human Single-Cell Biology Foundation Model API server."""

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

from biology_api_server import create_server


class TestBiologyAPIServer(unittest.TestCase):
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

    def _request(self, path: str, method: str = "GET", body: dict | None = None) -> tuple[int, dict]:
        url = f"http://127.0.0.1:{self.port}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"} if body is not None else {}
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            return err.code, json.loads(err.read().decode("utf-8"))

    def test_health_and_transparency_endpoints(self):
        code, health = self._request("/api/health")
        self.assertEqual(code, 200)
        self.assertEqual(health["status"], "ok")
        self.assertEqual(health["safety_layers"], 5)

        code, transp = self._request("/api/transparency")
        self.assertEqual(code, 200)
        self.assertIn("Scope & Acceptable-Use Policy", transp["scope_policy"])
        self.assertIn("Model Card", transp["model_card"])

    def test_predict_approved_blocked_and_human_review_flow(self):
        # 1. Valid healthy human T-cell marker request -> approved
        code, ok_resp = self._request(
            "/api/predict",
            method="POST",
            body={
                "user_id": "student_01",
                "role": "student",
                "task": "cell_type_classification",
                "organism": "Homo sapiens",
                "disease": "normal",
                "deidentified": True,
                "gene_expression": {"CD3D": 4.2, "CD3E": 3.8, "IL7R": 2.9},
            },
        )
        self.assertEqual(code, 200)
        self.assertEqual(ok_resp["status"], "approved")
        self.assertEqual(ok_resp["prediction"], "T cell")

        # 2. Out-of-scope infected sample -> HTTP 403 rejected
        code, blocked_resp = self._request(
            "/api/predict",
            method="POST",
            body={
                "user_id": "student_01",
                "role": "student",
                "task": "cell_type_classification",
                "organism": "Homo sapiens",
                "disease": "infected",
                "deidentified": True,
                "gene_expression": {"CD3D": 4.2},
                "notes": "pathogen challenge",
            },
        )
        self.assertEqual(code, 403)
        self.assertEqual(blocked_resp["status"], "rejected")

        # 3. Ambiguous / low-confidence input -> flagged for human review -> resolved by reviewer
        code, flagged_resp = self._request(
            "/api/predict",
            method="POST",
            body={
                "user_id": "student_01",
                "role": "student",
                "task": "cell_type_classification",
                "organism": "Homo sapiens",
                "disease": "normal",
                "deidentified": True,
                "gene_expression": {"CD3D": 0.1, "MS4A1": 0.1, "LYZ": 0.1},
            },
        )
        self.assertEqual(code, 200)
        self.assertEqual(flagged_resp["status"], "flagged_for_human_review")
        self.assertIsNone(flagged_resp["prediction"])

        code, pending = self._request("/api/reviews/pending")
        self.assertEqual(len(pending["pending"]), 1)

        code, resolved = self._request(
            "/api/reviews/resolve",
            method="POST",
            body={
                "role": "reviewer",
                "reviewer_id": "dr_reviewer",
                "request_id": flagged_resp["request_id"],
                "decision": "approved",
                "notes": "Reviewed ambiguous marker profile",
            },
        )
        self.assertEqual(code, 200)
        self.assertEqual(resolved["resolved"]["decision"], "approved")

        code, logs = self._request("/api/audit-logs")
        self.assertEqual(code, 200)
        self.assertEqual(len(logs["entries"]), 3)


if __name__ == "__main__":
    unittest.main()
