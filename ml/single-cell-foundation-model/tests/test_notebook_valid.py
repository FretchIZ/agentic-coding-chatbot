"""Validate the Colab T4 walkthrough notebook structure and Python code cells."""

import ast
import json
import unittest
from pathlib import Path

NOTEBOOK_PATH = (
    Path(__file__).resolve().parent.parent / "notebooks" / "track_a_colab_t4_walkthrough.ipynb"
)


class TestColabNotebook(unittest.TestCase):
    def test_valid_nbformat_and_all_steps_present(self):
        self.assertTrue(NOTEBOOK_PATH.exists(), f"Missing notebook at {NOTEBOOK_PATH}")
        nb = json.loads(NOTEBOOK_PATH.read_text(encoding="utf-8"))
        self.assertEqual(nb.get("nbformat"), 4)
        self.assertEqual(nb.get("metadata", {}).get("accelerator"), "GPU")
        self.assertGreaterEqual(len(nb.get("cells", [])), 15)

        full_text = "\n".join("".join(c.get("source", [])) for c in nb["cells"])
        for step_num in range(1, 9):
            self.assertIn(f"Step {step_num}:", full_text)

    def test_code_cells_parse_as_valid_python(self):
        nb = json.loads(NOTEBOOK_PATH.read_text(encoding="utf-8"))
        for idx, cell in enumerate(nb["cells"]):
            if cell.get("cell_type") != "code":
                continue
            lines = [ln for ln in cell.get("source", []) if not ln.lstrip().startswith("!")]
            src = "".join(lines).strip()
            if src:
                ast.parse(src, filename=f"notebook_cell_{idx}")


if __name__ == "__main__":
    unittest.main()
