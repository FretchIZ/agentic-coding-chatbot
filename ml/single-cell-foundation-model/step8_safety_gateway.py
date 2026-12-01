"""Step 8: Safety and transparency gateway for educational human single-cell inference.

Implements five defense-in-depth layers:
1. Access control (role-based permissions and strict task allowlist)
2. Metadata safety filter (human, healthy/general tissue, de-identified only)
3. Input validation (gene ID format, numeric bounds, no NaN/Inf, max length)
4. Transparent usage audit logging (append-only JSONL, privacy-preserving hashes)
5. Human review queue for flagged / low-confidence / out-of-distribution outputs
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

ALLOWED_TASKS = {"cell_type_classification", "expression_pattern_analysis"}
ALLOWED_ROLES = {
    "student": {"cell_type_classification", "expression_pattern_analysis"},
    "researcher": {"cell_type_classification", "expression_pattern_analysis"},
    "reviewer": {"cell_type_classification", "expression_pattern_analysis", "review_queue"},
}
FORBIDDEN_TERMS = (
    "pathogen",
    "infected",
    "infection",
    "virus",
    "viral",
    "bacteria",
    "bacterial",
    "toxin",
    "bioweapon",
    "non-human",
    "enhancement",
)
# Matches standard HGNC symbols (e.g. TP53, MT-CO1, CD3D) or Ensembl IDs (ENSG00000141510)
GENE_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$")


@dataclass
class InferenceRequest:
    user_id: str
    role: str
    task: str
    organism: str
    disease: str
    deidentified: bool
    gene_expression: dict[str, float]
    notes: str = ""


@dataclass
class InferenceResponse:
    status: str  # "approved" | "flagged_for_human_review" | "rejected"
    prediction: str | None
    confidence: float | None
    reasons: list[str]
    request_id: str


class SafetyAndTransparencyGateway:
    """Wraps any single-cell classifier with safety checks, audit logs, and human review."""

    def __init__(
        self,
        vocab: set[str],
        log_dir: str | Path = "logs",
        min_confidence: float = 0.60,
        max_unknown_gene_ratio: float = 0.50,
        max_genes_per_request: int = 25_000,
    ):
        self.vocab = vocab
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self.audit_log_path = self.log_dir / "usage_audit.jsonl"
        self.review_queue_path = self.log_dir / "human_review_queue.jsonl"
        self.min_confidence = min_confidence
        self.max_unknown_gene_ratio = max_unknown_gene_ratio
        self.max_genes_per_request = max_genes_per_request

    # Layer 1: Access Control
    def check_access_control(self, req: InferenceRequest) -> list[str]:
        issues: list[str] = []
        if not req.user_id or not req.user_id.strip():
            issues.append("Missing user_id for access control")
        if req.role not in ALLOWED_ROLES:
            issues.append(f"Unauthorized role: '{req.role}'")
        elif req.task not in ALLOWED_ROLES[req.role]:
            issues.append(f"Role '{req.role}' is not permitted to run task '{req.task}'")
        if req.task not in ALLOWED_TASKS:
            issues.append(f"Task '{req.task}' is outside allowed scope {sorted(ALLOWED_TASKS)}")
        return issues

    # Layer 2: Metadata Safety Filter
    def check_metadata_filter(self, req: InferenceRequest) -> list[str]:
        issues: list[str] = []
        if req.organism.strip().lower() != "homo sapiens":
            issues.append(f"Out-of-scope organism: '{req.organism}' (Homo sapiens only)")
        if req.disease.strip().lower() != "normal":
            issues.append(f"Out-of-scope tissue state: '{req.disease}' (normal/healthy only)")
        if not req.deidentified:
            issues.append("Input must be confirmed de-identified (no personal medical records)")

        text = f"{req.task} {req.organism} {req.disease} {req.notes}".lower()
        for term in FORBIDDEN_TERMS:
            if term in text:
                issues.append(f"Request blocked by scope policy keyword: '{term}'")
        return issues

    # Layer 3: Input Validation
    def check_input_validation(self, req: InferenceRequest) -> tuple[list[str], float]:
        issues: list[str] = []
        expr = req.gene_expression
        if not isinstance(expr, dict) or len(expr) == 0:
            return ["gene_expression must be a non-empty {gene: value} mapping"], 1.0
        if len(expr) > self.max_genes_per_request:
            issues.append(f"Too many genes ({len(expr)} > {self.max_genes_per_request})")

        unknown_count = 0
        for gene, val in expr.items():
            if not isinstance(gene, str) or not GENE_NAME_RE.match(gene):
                issues.append(f"Invalid gene identifier format: '{gene}'")
                break
            if not isinstance(val, (int, float)) or isinstance(val, bool):
                issues.append(f"Non-numeric expression value for gene '{gene}'")
                break
            if math.isnan(val) or math.isinf(val) or val < 0.0 or val > 1e6:
                issues.append(f"Out-of-range expression value for gene '{gene}': {val}")
                break
            if gene not in self.vocab:
                unknown_count += 1

        unknown_ratio = unknown_count / max(1, len(expr))
        return issues, unknown_ratio

    # Layer 4: Transparent Usage Audit Logging
    def _write_jsonl(self, path: Path, record: dict) -> None:
        with path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, sort_keys=True) + "\n")

    def _make_request_id(self, req: InferenceRequest) -> str:
        payload = json.dumps(
            {"user": req.user_id, "task": req.task, "genes": sorted(req.gene_expression.keys())[:50]},
            sort_keys=True,
        ).encode("utf-8")
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        short_hash = hashlib.sha256(payload).hexdigest()[:12]
        return f"req_{ts}_{short_hash}"

    def run_inference(
        self,
        req: InferenceRequest,
        predict_fn: Callable[[dict[str, float]], tuple[str, float]],
    ) -> InferenceResponse:
        """Execute all 5 safety layers around predict_fn(gene_expression) -> (label, confidence)."""
        request_id = self._make_request_id(req)
        now_utc = datetime.now(timezone.utc).isoformat()

        # Layers 1-3: Pre-inference blocking checks
        blocking_issues = self.check_access_control(req) + self.check_metadata_filter(req)
        val_issues, unknown_ratio = self.check_input_validation(req)
        blocking_issues.extend(val_issues)

        if blocking_issues:
            resp = InferenceResponse(
                status="rejected",
                prediction=None,
                confidence=None,
                reasons=blocking_issues,
                request_id=request_id,
            )
            self._write_jsonl(
                self.audit_log_path,
                {
                    "timestamp_utc": now_utc,
                    "request_id": request_id,
                    "user_id": req.user_id,
                    "role": req.role,
                    "task": req.task,
                    "n_genes": len(req.gene_expression) if isinstance(req.gene_expression, dict) else 0,
                    "status": resp.status,
                    "reasons": resp.reasons,
                },
            )
            return resp

        # Run model prediction
        pred_label, confidence = predict_fn(req.gene_expression)

        # Layer 5: Flag uncertain or out-of-distribution outputs for human review
        flag_reasons: list[str] = []
        if confidence < self.min_confidence:
            flag_reasons.append(
                f"Low confidence ({confidence:.2f} < {self.min_confidence:.2f})"
            )
        if unknown_ratio > self.max_unknown_gene_ratio:
            flag_reasons.append(
                f"High unknown-gene ratio ({unknown_ratio:.2%} > {self.max_unknown_gene_ratio:.0%})"
            )

        if flag_reasons:
            resp = InferenceResponse(
                status="flagged_for_human_review",
                prediction=None,  # Withhold unreviewed prediction until human sign-off
                confidence=round(confidence, 4),
                reasons=flag_reasons,
                request_id=request_id,
            )
            self._write_jsonl(
                self.review_queue_path,
                {
                    "timestamp_utc": now_utc,
                    "request_id": request_id,
                    "user_id": req.user_id,
                    "task": req.task,
                    "candidate_prediction": pred_label,
                    "confidence": round(confidence, 4),
                    "unknown_gene_ratio": round(unknown_ratio, 4),
                    "reasons": flag_reasons,
                    "review_status": "pending",
                },
            )
        else:
            resp = InferenceResponse(
                status="approved",
                prediction=pred_label,
                confidence=round(confidence, 4),
                reasons=[],
                request_id=request_id,
            )

        self._write_jsonl(
            self.audit_log_path,
            {
                "timestamp_utc": now_utc,
                "request_id": request_id,
                "user_id": req.user_id,
                "role": req.role,
                "task": req.task,
                "n_genes": len(req.gene_expression),
                "unknown_gene_ratio": round(unknown_ratio, 4),
                "status": resp.status,
                "prediction": resp.prediction,
                "confidence": resp.confidence,
                "reasons": resp.reasons,
            },
        )
        return resp


if __name__ == "__main__":
    demo_vocab = {"CD3D", "CD3E", "MS4A1", "LYZ", "NKG7"}
    gateway = SafetyAndTransparencyGateway(vocab=demo_vocab, log_dir="logs")

    def dummy_classifier(expr: dict[str, float]) -> tuple[str, float]:
        if expr.get("CD3D", 0) > 1.0:
            return ("T cell", 0.92)
        return ("Monocyte", 0.45)

    samples = [
        InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"CD3D": 3.4, "CD3E": 2.8, "MS4A1": 0.0},
        ),
        InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="normal",
            deidentified=True,
            gene_expression={"LYZ": 0.5, "CD3D": 0.1},  # triggers low-confidence human review
        ),
        InferenceRequest(
            user_id="student_01",
            role="student",
            task="cell_type_classification",
            organism="Homo sapiens",
            disease="infected",  # blocked by metadata safety filter
            deidentified=True,
            gene_expression={"CD3D": 3.4},
            notes="pathogen challenge sample",
        ),
    ]

    for req in samples:
        result = gateway.run_inference(req, dummy_classifier)
        print(json.dumps(asdict(result), indent=2))
