"""Human-in-the-loop review utility for inspecting and resolving flagged inference outputs."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path


def list_pending_reviews(queue_path: str | Path = "logs/human_review_queue.jsonl") -> list[dict]:
    path = Path(queue_path)
    if not path.exists():
        return []
    pending = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        if item.get("review_status") == "pending":
            pending.append(item)
    return pending


def record_review_decision(
    request_id: str,
    reviewer_id: str,
    decision: str,
    notes: str = "",
    queue_path: str | Path = "logs/human_review_queue.jsonl",
    decisions_log_path: str | Path = "logs/human_review_decisions.jsonl",
) -> dict:
    """Record a human reviewer's approve/reject decision in an append-only audit log."""
    if decision not in {"approved", "rejected"}:
        raise ValueError("decision must be 'approved' or 'rejected'")
    if not reviewer_id.strip():
        raise ValueError("reviewer_id is required")

    q_path = Path(queue_path)
    if not q_path.exists():
        raise FileNotFoundError(f"Review queue not found: {q_path}")

    updated_lines: list[str] = []
    found = False
    for line in q_path.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        item = json.loads(line)
        if item.get("request_id") == request_id and item.get("review_status") == "pending":
            item["review_status"] = decision
            item["reviewed_by"] = reviewer_id
            found = True
        updated_lines.append(json.dumps(item, sort_keys=True))

    if not found:
        raise KeyError(f"Pending request_id '{request_id}' not found in review queue")

    q_path.write_text("\n".join(updated_lines) + "\n", encoding="utf-8")

    audit_entry = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "request_id": request_id,
        "reviewer_id": reviewer_id,
        "decision": decision,
        "notes": notes,
    }
    d_path = Path(decisions_log_path)
    d_path.parent.mkdir(parents=True, exist_ok=True)
    with d_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(audit_entry, sort_keys=True) + "\n")
    return audit_entry


if __name__ == "__main__":
    items = list_pending_reviews()
    print(f"Pending human reviews: {len(items)}")
    for item in items:
        print(
            f"  - {item['request_id']} | candidate={item['candidate_prediction']} "
            f"| conf={item['confidence']} | reasons={item['reasons']}"
        )
