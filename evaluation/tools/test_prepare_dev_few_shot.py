from __future__ import annotations

import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import evaluate_proposal as evaluator  # noqa: E402
import prepare_dev_few_shot as few_shot  # noqa: E402


class PrepareDevFewShotTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.manifest = self.root / "manifest.csv"
        self.spec = self.root / "spec.json"
        rows = []
        for item_id, group_id, split in (
            ("dev-1", "source-1", "DEV"),
            ("dev-2", "source-2", "DEV"),
            ("test-1", "source-3", "TEST"),
        ):
            rows.append({
                "item_id": item_id, "source_group_id": group_id, "course_id": "course-1",
                "split": split, "sampling_group": "clean", "source_kind": "natural",
                "stem": f"Question {item_id}", "option_a": "A", "option_b": "B",
                "option_c": "C", "option_d": "D", "correct_label": "A",
            })
        with self.manifest.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=evaluator.MANIFEST_FIELDS)
            writer.writeheader()
            writer.writerows(rows)

    def tearDown(self) -> None:
        self.temp.cleanup()

    @staticmethod
    def _output() -> dict:
        return {"analysis": {"self_solve_reasoning": "test", "predicted_answer": "A",
                              "matches_correct_label": True},
                "has_issue": False, "suggested_difficulty": None, "suggestions": []}

    def test_prepares_only_manifest_content_from_dev_with_manifest_hash(self) -> None:
        self.spec.write_text(json.dumps([{"item_id": "dev-1", "output": self._output()}]), encoding="utf-8")
        prepared = few_shot.prepare(self.manifest, self.spec, 1)
        self.assertEqual(prepared["source_split"], "DEV")
        self.assertEqual(prepared["format_version"], 1)
        self.assertEqual(prepared["requested_count"], 1)
        self.assertEqual(prepared["manifest_sha256"], evaluator.sha256_file(self.manifest))
        self.assertEqual(prepared["examples"][0]["split"], "DEV")
        self.assertEqual(prepared["examples"][0]["input"]["stem"], "Question dev-1")
        self.assertEqual(prepared["examples"][0]["source_group_id"], "source-1")

    def test_rejects_test_items_and_duplicate_source_groups(self) -> None:
        self.spec.write_text(json.dumps([{"item_id": "test-1", "output": self._output()}]), encoding="utf-8")
        with self.assertRaisesRegex(evaluator.EvaluationError, "not DEV"):
            few_shot.prepare(self.manifest, self.spec, 1)

        rows = [{"item_id": "dev-1", "output": self._output()},
                {"item_id": "dev-1", "output": self._output()}]
        self.spec.write_text(json.dumps(rows), encoding="utf-8")
        with self.assertRaisesRegex(evaluator.EvaluationError, "duplicate"):
            few_shot.prepare(self.manifest, self.spec, 2)

        with self.manifest.open("r", encoding="utf-8", newline="") as stream:
            manifest_rows = list(csv.DictReader(stream))
        manifest_rows[1]["source_group_id"] = "source-1"
        with self.manifest.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=evaluator.MANIFEST_FIELDS)
            writer.writeheader()
            writer.writerows(manifest_rows)
        rows = [{"item_id": "dev-1", "output": self._output()},
                {"item_id": "dev-2", "output": self._output()}]
        self.spec.write_text(json.dumps(rows), encoding="utf-8")
        with self.assertRaisesRegex(evaluator.EvaluationError, "distinct source groups"):
            few_shot.prepare(self.manifest, self.spec, 2)

    def test_requires_exact_requested_k_and_supported_labels(self) -> None:
        self.spec.write_text(json.dumps([{"item_id": "dev-1", "output": self._output()}]), encoding="utf-8")
        with self.assertRaisesRegex(evaluator.EvaluationError, "exactly 3"):
            few_shot.prepare(self.manifest, self.spec, 3)

        bad = self._output()
        bad["suggestions"] = [{"issue_type": "style", "severity": "medium", "target_field": "stem",
                               "original_text": None, "proposed_text": None, "explanation": "not scored"}]
        self.spec.write_text(json.dumps([{"item_id": "dev-1", "output": bad}]), encoding="utf-8")
        with self.assertRaisesRegex(evaluator.EvaluationError, "unsupported issue_type"):
            few_shot.prepare(self.manifest, self.spec, 1)

    def test_legacy_presentation_example_is_written_as_grammar(self) -> None:
        example = self._output()
        example["has_issue"] = True
        example["suggestions"] = [{"issue_type": "presentation", "severity": "medium",
                                   "target_field": "stem", "original_text": "text",
                                   "proposed_text": "clearer text", "explanation": "wording"}]
        self.spec.write_text(json.dumps([{"item_id": "dev-1", "output": example}]), encoding="utf-8")
        prepared = few_shot.prepare(self.manifest, self.spec, 1)
        self.assertEqual(prepared["examples"][0]["output"]["suggestions"][0]["issue_type"], "grammar")


if __name__ == "__main__":
    unittest.main()
