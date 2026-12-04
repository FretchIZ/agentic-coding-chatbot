"""Safe & transparent HTTP API + interactive playground for the Human Single-Cell Foundation Model.

Zero external dependencies required to run the educational demo mode; automatically uses
trained PyTorch checkpoints (`checkpoints/best_classifier.pt`) when present.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable

from multicell.multicell_safety import MultiCellRequest, run_multicell_inference
from review_cli import list_pending_reviews, record_review_decision
from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway

MODULE_DIR = Path(__file__).resolve().parent

# Canonical healthy human PBMC marker genes used when no trained checkpoint is loaded yet
DEFAULT_MARKER_VOCAB = {
    "CD3D",
    "CD3E",
    "IL7R",
    "CD8A",
    "MS4A1",
    "CD79A",
    "LYZ",
    "S100A8",
    "FCGR3A",
    "NKG7",
    "GNLY",
    "PPBP",
    "MALAT1",
}


def educational_marker_predictor(gene_expr: dict[str, float]) -> tuple[str, float]:
    """Lightweight interpretable fallback classifier when checkpoints/best_classifier.pt is absent."""
    scores = {
        "T cell": gene_expr.get("CD3D", 0.0) + gene_expr.get("CD3E", 0.0) + 0.5 * gene_expr.get("IL7R", 0.0),
        "B cell": gene_expr.get("MS4A1", 0.0) + gene_expr.get("CD79A", 0.0),
        "Monocyte": gene_expr.get("LYZ", 0.0) + gene_expr.get("S100A8", 0.0) + 0.5 * gene_expr.get("FCGR3A", 0.0),
        "NK cell": gene_expr.get("NKG7", 0.0) + gene_expr.get("GNLY", 0.0),
    }
    best_label = max(scores, key=scores.get)
    # Softmax confidence over marker scores
    max_s = max(scores.values())
    exps = {k: math.exp(v - max_s) for k, v in scores.items()}
    total = sum(exps.values())
    confidence = exps[best_label] / total
    return best_label, float(confidence)


def load_predictor_and_vocab(base_dir: Path = MODULE_DIR) -> tuple[Callable, set[str], str]:
    """Load trained PyTorch checkpoint if available; otherwise use the educational marker fallback."""
    ckpt = base_dir / "checkpoints" / "best_classifier.pt"
    vocab_path = base_dir / "gene_vocab.json"
    label_path = base_dir / "label_map.json"

    if ckpt.exists() and vocab_path.exists() and label_path.exists():
        try:
            import torch
            import torch.nn.functional as F
            from step3_tokenize import MAX_LEN, START_ID
            from step4_model import SingleCellTransformer
            from step6_finetune import CellTypeClassifier

            vocab = json.loads(vocab_path.read_text(encoding="utf-8"))
            label2id = json.loads(label_path.read_text(encoding="utf-8"))
            id2label = {v: k for k, v in label2id.items()}
            device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

            cfg_path = base_dir / "checkpoints" / "model_config.json"
            mcfg = json.loads(cfg_path.read_text(encoding="utf-8")) if cfg_path.exists() else {}
            enc = SingleCellTransformer(
                vocab_size=len(vocab),
                d_model=int(mcfg.get("d_model", 512)),
                n_layers=int(mcfg.get("n_layers", 6)),
                n_heads=int(mcfg.get("n_heads", 8)),
            )
            clf = CellTypeClassifier(enc, num_classes=len(label2id)).to(device)
            clf.load_state_dict(torch.load(ckpt, map_location=device, weights_only=True))
            clf.eval()

            @torch.no_grad()
            def torch_predict(expr: dict[str, float]) -> tuple[str, float]:
                ranked = sorted(
                    ((vocab[g], v) for g, v in expr.items() if g in vocab and v > 0),
                    key=lambda kv: -kv[1],
                )
                if not ranked:
                    return id2label[0], 0.0
                max_expr = max(v for _, v in ranked)
                tokens = [START_ID] + [tid for tid, _ in ranked[: MAX_LEN - 1]]
                ids = torch.tensor([tokens], dtype=torch.long, device=device)
                probs = F.softmax(clf(ids, torch.ones_like(ids)), dim=-1)[0]
                conf, pred_id = torch.max(probs, dim=-1)
                calibrated_conf = float(conf.item()) * min(1.0, max_expr / 1.0)
                return id2label[int(pred_id.item())], calibrated_conf

            return torch_predict, set(vocab.keys()), "pytorch_checkpoint"
        except Exception:
            pass

    return educational_marker_predictor, set(DEFAULT_MARKER_VOCAB), "educational_marker_fallback"


PLAYGROUND_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Human Single-Cell Biology Foundation Model — Safety & Transparency Gateway</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 920px; margin: 2rem auto; padding: 0 1rem; color: #111; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; background: #e6f4ea; color: #137333; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-top: 1rem; }
    textarea, input, select { width: 100%; box-sizing: border-box; padding: 8px; margin-top: 4px; font-family: monospace; }
    button { margin-top: 10px; padding: 8px 16px; cursor: pointer; background: #1a73e8; color: #fff; border: none; border-radius: 6px; }
    pre { background: #f6f8fa; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 13px; }
    .card { border: 1px solid #ddd; border-radius: 10px; padding: 14px; }
  </style>
</head>
<body>
  <h1>Human Single-Cell Biology Foundation Model</h1>
  <span class="badge">Research Assistant • Healthy Human Data Only • 5-Layer Safety Gateway</span>
  <div class="grid">
    <div class="card">
      <h3>Run Safe Cell-Type Classification</h3>
      <label>User ID <input id="user_id" value="student_01" /></label>
      <label>Role <select id="role"><option>student</option><option>researcher</option><option>reviewer</option></select></label>
      <label>Organism <input id="organism" value="Homo sapiens" /></label>
      <label>Tissue State <input id="disease" value="normal" /></label>
      <label>Gene Expression JSON
        <textarea id="genes" rows="5">{"CD3D": 4.2, "CD3E": 3.6, "IL7R": 2.9, "MS4A1": 0.0}</textarea>
      </label>
      <button onclick="runPredict()">Classify Cell</button>
    </div>
    <div class="card">
      <h3>Gateway Response</h3>
      <pre id="output">Click "Classify Cell" to test the 5-layer safety gateway.</pre>
      <h4>Pending Human Reviews (<span id="pending_count">0</span>)</h4>
      <pre id="reviews">[]</pre>
    </div>
  </div>
  <script>
    async function refreshReviews() {
      const r = await fetch('/api/reviews/pending');
      const data = await r.json();
      document.getElementById('pending_count').textContent = data.pending.length;
      document.getElementById('reviews').textContent = JSON.stringify(data.pending, null, 2);
    }
    async function runPredict() {
      const payload = {
        user_id: document.getElementById('user_id').value,
        role: document.getElementById('role').value,
        task: 'cell_type_classification',
        organism: document.getElementById('organism').value,
        disease: document.getElementById('disease').value,
        deidentified: true,
        gene_expression: JSON.parse(document.getElementById('genes').value),
      };
      const res = await fetch('/api/predict', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)
      });
      document.getElementById('output').textContent = JSON.stringify(await res.json(), null, 2);
      refreshReviews();
    }
    refreshReviews();
  </script>
</body>
</html>
"""


def create_server(
    host: str = "127.0.0.1",
    port: int = 8080,
    log_dir: str | Path = MODULE_DIR / "logs",
    base_dir: Path = MODULE_DIR,
) -> ThreadingHTTPServer:
    predict_fn, vocab, mode = load_predictor_and_vocab(base_dir=base_dir)
    gateway = SafetyAndTransparencyGateway(vocab=vocab, log_dir=log_dir)

    class BiologyAPIHandler(BaseHTTPRequestHandler):
        def _send_json(self, status_code: int, payload: dict) -> None:
            body = json.dumps(payload, indent=2).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            return json.loads(raw.decode("utf-8"))

        def log_message(self, format: str, *args) -> None:  # noqa: A002
            return  # Keep test output clean; audit logging is handled by SafetyAndTransparencyGateway

        def do_GET(self) -> None:
            if self.path == "/":
                html = PLAYGROUND_HTML.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(html)))
                self.end_headers()
                self.wfile.write(html)
            elif self.path == "/api/health":
                self._send_json(
                    200,
                    {"status": "ok", "mode": mode, "vocab_size": len(vocab), "safety_layers": 5},
                )
            elif self.path == "/api/transparency":
                scope = (base_dir / "SCOPE_POLICY.md").read_text(encoding="utf-8")
                card = (base_dir / "MODEL_CARD.md").read_text(encoding="utf-8")
                self._send_json(200, {"scope_policy": scope, "model_card": card})
            elif self.path == "/api/reviews/pending":
                pending = list_pending_reviews(gateway.review_queue_path)
                self._send_json(200, {"pending": pending})
            elif self.path == "/api/audit-logs":
                entries = []
                if gateway.audit_log_path.exists():
                    lines = gateway.audit_log_path.read_text(encoding="utf-8").splitlines()
                    entries = [json.loads(ln) for ln in lines[-50:] if ln.strip()]
                self._send_json(200, {"entries": entries})
            else:
                self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:
            if self.path == "/api/predict":
                try:
                    body = self._read_json()
                    req = InferenceRequest(
                        user_id=str(body.get("user_id", "")),
                        role=str(body.get("role", "")),
                        task=str(body.get("task", "cell_type_classification")),
                        organism=str(body.get("organism", "")),
                        disease=str(body.get("disease", "")),
                        deidentified=bool(body.get("deidentified", False)),
                        gene_expression=body.get("gene_expression", {}),
                        notes=str(body.get("notes", "")),
                    )
                except Exception as exc:
                    self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
                    return

                resp = gateway.run_inference(req, predict_fn)
                status = 200 if resp.status != "rejected" else 403
                self._send_json(status, asdict(resp))
            elif self.path == "/api/predict-multicell":
                try:
                    body = self._read_json()
                    mc_req = MultiCellRequest(
                        user_id=str(body.get("user_id", "")),
                        role=str(body.get("role", "")),
                        task=str(body.get("task", "cell_type_classification")),
                        organism=str(body.get("organism", "")),
                        disease=str(body.get("disease", "")),
                        deidentified=bool(body.get("deidentified", False)),
                        tissue=str(body.get("tissue", "general")),
                        cells=body.get("cells", []),
                        notes=str(body.get("notes", "")),
                    )
                except Exception as exc:
                    self._send_json(400, {"error": f"Invalid JSON payload: {exc}"})
                    return

                mc_resp = run_multicell_inference(mc_req, gateway, predict_fn)
                status = 200 if mc_resp["status"] != "rejected" else 403
                self._send_json(status, mc_resp)
            elif self.path == "/api/reviews/resolve":
                try:
                    body = self._read_json()
                    if body.get("role") != "reviewer":
                        self._send_json(403, {"error": "Only role='reviewer' can resolve queued outputs"})
                        return
                    entry = record_review_decision(
                        request_id=str(body["request_id"]),
                        reviewer_id=str(body["reviewer_id"]),
                        decision=str(body["decision"]),
                        notes=str(body.get("notes", "")),
                        queue_path=gateway.review_queue_path,
                        decisions_log_path=Path(log_dir) / "human_review_decisions.jsonl",
                    )
                    self._send_json(200, {"resolved": entry})
                except (KeyError, ValueError, FileNotFoundError) as exc:
                    self._send_json(400, {"error": str(exc)})
            else:
                self._send_json(404, {"error": "Not found"})

    return ThreadingHTTPServer((host, port), BiologyAPIHandler)


if __name__ == "__main__":
    server = create_server(host="127.0.0.1", port=8080)
    print("Human Single-Cell Biology Foundation Model API running on http://127.0.0.1:8080")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
