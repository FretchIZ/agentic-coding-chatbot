"""Validate the Colab T4 walkthrough notebook structure and Python code cells."""

import ast
import json
import unittest
from pathlib import Path

NOTEBOOKS = [
    Path(__file__).resolve().parent.parent / "notebooks" / "track_a_colab_t4_walkthrough.ipynb",
    Path(__file__).resolve().parent.parent / "notebooks" / "track_b_pretrained_3b_qlora_colab.ipynb",
]


class TestColabNotebook(unittest.TestCase):
    def test_valid_nbformat_and_all_steps_present(self):
        for nb_path in NOTEBOOKS:
            with self.subTest(notebook=nb_path.name):
                self.assertTrue(nb_path.exists(), f"Missing notebook at {nb_path}")
                nb = json.loads(nb_path.read_text(encoding="utf-8"))
                self.assertEqual(nb.get("nbformat"), 4)
                self.assertEqual(nb.get("metadata", {}).get("accelerator"), "GPU")
                self.assertGreaterEqual(len(nb.get("cells", [])), 15)

                full_text = "\n".join("".join(c.get("source", [])) for c in nb["cells"])
                for step_num in range(1, 9):
                    self.assertIn(f"Step {step_num}:", full_text)

    def test_code_cells_parse_as_valid_python(self):
        for nb_path in NOTEBOOKS:
            with self.subTest(notebook=nb_path.name):
                nb = json.loads(nb_path.read_text(encoding="utf-8"))
                for idx, cell in enumerate(nb["cells"]):
                    if cell.get("cell_type") != "code":
                        continue
                    lines = [ln for ln in cell.get("source", []) if not ln.lstrip().startswith("!")]
                    src = "".join(lines).strip()
                    if src:
                        ast.parse(src, filename=f"{nb_path.name}_cell_{idx}")


if __name__ == "__main__":
    unittest.main()
