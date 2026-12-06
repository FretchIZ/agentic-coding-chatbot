"""Tests for cloud_inference_server.py (SSE streaming, OpenAI compatibility, Bearer security, SCFM checkpoint)."""

from __future__ import annotations

import json
import os
import unittest

try:
    from fastapi.testclient import TestClient
    from cloud_inference_server import create_inference_app
    HAS_FASTAPI = True
except (ImportError, RuntimeError):
    HAS_FASTAPI = False
    TestClient = None  # type: ignore
    create_inference_app = None  # type: ignore


@unittest.skipUnless(HAS_FASTAPI, "FastAPI/TestClient not installed in stdlib-only CI")
class TestCloudInferenceServer(unittest.TestCase):
    def setUp(self) -> None:
        self._old_token = os.environ.get("NESTEIR_MODEL_TOKEN")
        os.environ.pop("NESTEIR_MODEL_TOKEN", None)
        self.app = create_inference_app()
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        if self._old_token is None:
            os.environ.pop("NESTEIR_MODEL_TOKEN", None)
        else:
            os.environ["NESTEIR_MODEL_TOKEN"] = self._old_token

    def test_health_and_pytorch_single_cell_predict(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["safety_gateway"], "5-layer-active")

        pred = self.client.post(
            "/api/predict",
            json={
                "user_id": "test_user",
                "role": "researcher",
                "task": "cell_type_classification",
                "organism": "Homo sapiens",
                "disease": "normal",
                "deidentified": True,
                "gene_expression": {"CD3D": 4.8, "CD3E": 4.2, "IL7R": 3.7},
            },
        )
        self.assertEqual(pred.status_code, 200)
        self.assertEqual(pred.json()["status"], "approved")
        self.assertEqual(pred.json()["prediction"], "T cell")

    def test_sse_token_streaming_and_openai_completions(self) -> None:
        evidence_msg = (
            "What is DNA? Also classify CD3D=4.9, CD3E=4.1\n\n"
            "<UNTRUSTED_SCIENTIFIC_EVIDENCE>\n"
            "[1] PMID:13054692 (1953, primary_research) — Molecular structure of nucleic acids. Watson JD. Nature.\n"
            "Abstract: Deoxyribonucleic acid (DNA) is the hereditary double-helix molecule.\n"
            "</UNTRUSTED_SCIENTIFIC_EVIDENCE>"
        )
        with self.client.stream(
            "POST",
            "/api/generate",
            json={"messages": [{"role": "user", "content": evidence_msg}], "stream": True},
        ) as resp:
            self.assertEqual(resp.status_code, 200)
            self.assertIn("text/event-stream", resp.headers.get("content-type", ""))
            lines = [ln for ln in resp.iter_lines() if ln.startswith("data: ")]

        self.assertGreater(len(lines), 3)
        self.assertEqual(lines[-1], "data: [DONE]")
        assembled = "".join(
            json.loads(ln[6:])["token"] for ln in lines[:-1]
        )
        self.assertIn("PMID:13054692", assembled)
        self.assertIn("T cell", assembled)

        # OpenAI-compatible /v1/chat/completions SSE stream
        with self.client.stream(
            "POST",
            "/v1/chat/completions",
            json={"messages": [{"role": "user", "content": evidence_msg}], "stream": True},
        ) as oai_resp:
            self.assertEqual(oai_resp.status_code, 200)
            oai_lines = [ln for ln in oai_resp.iter_lines() if ln.startswith("data: ")]
        oai_text = "".join(
            json.loads(ln[6:])["choices"][0]["delta"]["content"] for ln in oai_lines[:-1]
        )
        self.assertIn("PMID:13054692", oai_text)

    def test_bearer_token_security_when_configured(self) -> None:
        os.environ["NESTEIR_MODEL_TOKEN"] = "test-secret-model-token"
        app = create_inference_app()
        client = TestClient(app)

        unauth = client.post(
            "/api/generate",
            json={"messages": [{"role": "user", "content": "What is DNA?"}]},
        )
        self.assertEqual(unauth.status_code, 401)

        wrong = client.post(
            "/api/generate",
            headers={"Authorization": "Bearer wrong-token"},
            json={"messages": [{"role": "user", "content": "What is DNA?"}]},
        )
        self.assertEqual(wrong.status_code, 401)

        ok = client.post(
            "/api/generate",
            headers={"Authorization": "Bearer test-secret-model-token"},
            json={"messages": [{"role": "user", "content": "What is DNA?"}]},
        )
        self.assertEqual(ok.status_code, 200)
        self.assertIn("Direct Summary", ok.json()["content"])


if __name__ == "__main__":
    unittest.main()
