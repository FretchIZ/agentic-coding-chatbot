"""Unit tests for the automated Model Card & Fairness Report generator."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

MODULE_DIR = Path(__file__).resolve().parent.parent
if str(MODULE_DIR) not in sys.path:
    sys.path.insert(0, str(MODULE_DIR))

from generate_model_card import generate_model_card_file, render_model_card


class TestModelCardGenerator(unittest.TestCase):
    def test_renders_metrics_and_flags_fairness_gap_over_threshold(self):
        metrics = {
            "held_out_donor_macro_f1_transformer": 0.8421,
            "held_out_donor_macro_f1_baseline": 0.8105,
            "unseen_dataset_macro_f1_transformer": 0.7750,
            "subgroup_max_min_gap": {"sex": 0.0312, "tissue": 0.1450},
            "num_test_cells": 250,
            "num_classes": 8,
        }
        md = render_model_card(metrics, fairness_gap_threshold=0.10)
        self.assertIn("0.8421", md)
        self.assertIn("0.8105", md)
        self.assertIn("0.7750", md)
        self.assertIn("`0.0312` (PASS)", md)
        self.assertIn("`0.1450` (REVIEW REQUIRED)", md)
        self.assertIn("exceeds threshold `0.10`", md)

    def test_file_roundtrip_all_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            m_path = Path(tmp) / "eval_metrics.json"
            out_path = Path(tmp) / "MODEL_CARD.md"
            m_path.write_text(
                json.dumps(
                    {
                        "held_out_donor_macro_f1_transformer": 0.89,
                        "held_out_donor_macro_f1_baseline": 0.85,
                        "subgroup_max_min_gap": {"sex": 0.02, "donor_id": 0.05},
                        "num_test_cells": 100,
                        "num_classes": 3,
                    }
                ),
                encoding="utf-8",
            )
            result_path = generate_model_card_file(m_path, out_path, fairness_gap_threshold=0.10)
            content = result_path.read_text(encoding="utf-8")
            self.assertIn("All evaluated subgroup gaps are within", content)


if __name__ == "__main__":
    unittest.main()
