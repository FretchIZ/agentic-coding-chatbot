"""Multi-cell batch safety gateway and healthy tissue cell-type composition analyzer."""

from __future__ import annotations

import sys
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable

PARENT_DIR = Path(__file__).resolve().parent.parent
if str(PARENT_DIR) not in sys.path:
    sys.path.insert(0, str(PARENT_DIR))

from step8_safety_gateway import InferenceRequest, SafetyAndTransparencyGateway

MAX_CELLS_PER_BATCH = 128


@dataclass
class MultiCellRequest:
    user_id: str
    role: str
    task: str
    organism: str
    disease: str
    deidentified: bool
    tissue: str
    cells: list[dict[str, float]]
    notes: str = ""


def run_multicell_inference(
    req: MultiCellRequest,
    gateway: SafetyAndTransparencyGateway,
    predict_fn: Callable[[dict[str, float]], tuple[str, float]],
    max_flagged_ratio: float = 0.30,
) -> dict:
    """Validate every cell in a healthy human multi-cell batch and aggregate tissue composition."""
    if not isinstance(req.cells, list) or len(req.cells) == 0:
        return {
            "status": "rejected",
            "reasons": ["cells must be a non-empty list of gene_expression mappings"],
            "n_cells": 0,
            "composition": {},
            "cell_results": [],
        }
    if len(req.cells) > MAX_CELLS_PER_BATCH:
        return {
            "status": "rejected",
            "reasons": [f"Too many cells in batch ({len(req.cells)} > {MAX_CELLS_PER_BATCH})"],
            "n_cells": len(req.cells),
            "composition": {},
            "cell_results": [],
        }

    cell_results: list[dict] = []
    counts: Counter[str] = Counter()
    rejected_count = 0
    flagged_count = 0

    for idx, expr in enumerate(req.cells):
        single_req = InferenceRequest(
            user_id=req.user_id,
            role=req.role,
            task=req.task,
            organism=req.organism,
            disease=req.disease,
            deidentified=req.deidentified,
            gene_expression=expr,
            notes=f"tissue={req.tissue} {req.notes}".strip(),
        )
        res = gateway.run_inference(single_req, predict_fn)
        res_dict = asdict(res)
        res_dict["cell_index"] = idx
        cell_results.append(res_dict)

        if res.status == "rejected":
            rejected_count += 1
        elif res.status == "flagged_for_human_review":
            flagged_count += 1
        elif res.status == "approved" and res.prediction is not None:
            counts[res.prediction] += 1

    total = len(req.cells)
    approved_total = sum(counts.values())
    composition = {
        ct: {"count": cnt, "proportion": round(cnt / approved_total, 4)}
        for ct, cnt in sorted(counts.items())
    } if approved_total > 0 else {}

    if rejected_count > 0:
        batch_status = "rejected"
    elif (flagged_count / total) > max_flagged_ratio:
        batch_status = "flagged_for_human_review"
    else:
        batch_status = "approved"

    return {
        "status": batch_status,
        "tissue": req.tissue,
        "n_cells": total,
        "approved_cells": approved_total,
        "flagged_cells": flagged_count,
        "rejected_cells": rejected_count,
        "composition": composition,
        "cell_results": cell_results,
    }
