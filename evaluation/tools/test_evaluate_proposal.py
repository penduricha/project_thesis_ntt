from __future__ import annotations

import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import evaluate_proposal as evaluator  # noqa: E402


class ProposalEvaluatorTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.manifest = self.root / "manifest.csv"
        self.annotator_a = self.root / "annotator-a.csv"
        self.annotator_b = self.root / "annotator-b.csv"
        self.gold = self.root / "gold.csv"
        self.predictions = self.root / "predictions.csv"
        self.compare = self.root / "compare.csv"
        self.metadata = self.root / "metadata.json"
        self.ids = ["clean-1", "spell-1", "grammar-1", "logic-1"]
        manifest_rows = []
        for index, item_id in enumerate(self.ids):
            manifest_rows.append({
                "item_id": item_id,
                "source_group_id": item_id,
                "course_id": "course-one",
                "split": "TEST",
                "sampling_group": ("clean", "spelling", "grammar", "logic")[index],
                "source_kind": "natural" if index < 2 else "injected",
                "stem": "Câu hỏi mẫu",
                "option_a": "A",
                "option_b": "B",
                "option_c": "C",
                "option_d": "D",
                "correct_label": "A",
            })
        self._write_csv(self.manifest, evaluator.MANIFEST_FIELDS, manifest_rows)

        gold_rows = [
            {"item_id": self.ids[0], **{issue: 0 for issue in evaluator.ISSUES}},
            {"item_id": self.ids[1], "spelling": 1, "grammar": 0, "logic": 0, "distractor": 0},
            {"item_id": self.ids[2], "spelling": 0, "grammar": 1, "logic": 0, "distractor": 0},
            {"item_id": self.ids[3], "spelling": 0, "grammar": 0, "logic": 1, "distractor": 0},
        ]
        self._write_csv(self.gold, evaluator.LABEL_FIELDS, gold_rows)
        annotator_a_rows = [dict(row, annotator_id="annotator-a") for row in gold_rows]
        annotator_b_rows = [dict(row, annotator_id="annotator-b") for row in gold_rows]
        annotator_b_rows[0]["spelling"] = 1
        self._write_csv(self.annotator_a, (*evaluator.LABEL_FIELDS, "annotator_id"), annotator_a_rows)
        self._write_csv(self.annotator_b, (*evaluator.LABEL_FIELDS, "annotator_id"), annotator_b_rows)

        prediction_rows = self._prediction_matrix({
            (self.ids[0], "spelling"): 1,  # false alarm on a clean question
            (self.ids[1], "spelling"): 1,  # true positive
            (self.ids[3], "logic"): 1,     # true positive
        })
        comparison_rows = self._prediction_matrix({})
        self._write_csv(self.predictions, evaluator.PREDICTION_FIELDS, prediction_rows)
        self._write_csv(self.compare, evaluator.PREDICTION_FIELDS, comparison_rows)
        self.metadata.write_text(json.dumps({
            "scenario_id": "E1-test-fixture",
            "run_id": "fixture-001",
            "timestamp_utc": "2026-12-10T00:00:00Z",
            "code_commit": "a" * 40,
            "dataset_version": "synthetic-unit-fixture-not-thesis-data",
            "platform": "unit test",
            "split": "TEST",
            "seed": 42,
        }), encoding="utf-8")

    def tearDown(self) -> None:
        self.temp.cleanup()

    @staticmethod
    def _write_csv(path: Path, columns: tuple[str, ...], rows: list[dict]) -> None:
        with path.open("w", encoding="utf-8", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=columns)
            writer.writeheader()
            writer.writerows(rows)

    def _prediction_matrix(self, positives: dict[tuple[str, str], int]) -> list[dict]:
        return [
            {"item_id": item_id, "issue_type": issue,
             "predicted": positives.get((item_id, issue), 0)}
            for item_id in self.ids for issue in evaluator.ISSUES
        ]

    def test_metrics_agreement_far_bootstrap_and_comparison_are_recorded(self) -> None:
        report = evaluator.evaluate(
            self.manifest, self.annotator_a, self.annotator_b, self.gold,
            self.predictions, self.metadata, "TEST", 40, 42, False, self.compare,
        )
        results = report["results"]
        self.assertAlmostEqual(results["per_issue"]["spelling"]["precision"], 0.5)
        self.assertEqual(results["per_issue"]["grammar"]["fn"], 1)
        self.assertAlmostEqual(results["macro_f1"], (2 / 3 + 1) / 4)
        self.assertAlmostEqual(results["micro"]["f1"], 2 / 3)
        self.assertEqual(results["clean_question_false_alarm_rate"]["estimate"], 1.0)
        self.assertEqual(report["inter_annotator_agreement_all_items_before_adjudication"]["spelling"]["kappa"], 0.5)
        self.assertEqual(len(results["macro_f1_source_group_bootstrap_95_ci"]), 2)
        self.assertEqual(results["comparison"]["mcnemar_exact"]["pooled_item_issue"]["discordant"], 3)
        self.assertEqual(report["input_hashes"]["manifest_sha256"], evaluator.sha256_file(self.manifest))

    def test_predictions_must_cover_every_item_issue_pair(self) -> None:
        self._write_csv(self.predictions, evaluator.PREDICTION_FIELDS, [])
        with self.assertRaises(evaluator.EvaluationError):
            evaluator.evaluate(
                self.manifest, self.annotator_a, self.annotator_b, self.gold,
                self.predictions, self.metadata, "TEST", 10, 1, False,
            )

    def test_legacy_presentation_maps_to_grammar_and_style_is_not_scored(self) -> None:
        legacy_labels = self.root / "legacy-labels.csv"
        self._write_csv(legacy_labels,
                        ("item_id", "spelling", "presentation", "logic", "distractor", "style"),
                        [{"item_id": self.ids[0], "spelling": 0, "presentation": 1,
                          "logic": 0, "distractor": 0, "style": 1}])
        labels = evaluator.load_labels(legacy_labels, {self.ids[0]})
        self.assertEqual(labels[self.ids[0]], {
            "spelling": 0, "grammar": 1, "logic": 0, "distractor": 0,
        })

        legacy_predictions = self.root / "legacy-predictions.csv"
        rows = self._prediction_matrix({(self.ids[2], "grammar"): 1})
        for row in rows:
            if row["issue_type"] == "grammar":
                row["issue_type"] = "presentation"
        rows.append({"item_id": self.ids[0], "issue_type": "style", "predicted": 1})
        self._write_csv(legacy_predictions, evaluator.PREDICTION_FIELDS, rows)
        predictions = evaluator.load_predictions(legacy_predictions, set(self.ids))
        self.assertEqual(predictions[(self.ids[2], "grammar")], 1)
        self.assertEqual(len(predictions), len(self.ids) * len(evaluator.ISSUES))
        self.assertFalse(any(issue == "style" for _, issue in predictions))

    def test_grammar_and_legacy_presentation_predictions_cannot_duplicate_a_cell(self) -> None:
        rows = self._prediction_matrix({})
        rows.append({"item_id": self.ids[0], "issue_type": "presentation", "predicted": 1})
        self._write_csv(self.predictions, evaluator.PREDICTION_FIELDS, rows)
        with self.assertRaisesRegex(evaluator.EvaluationError, "duplicate prediction"):
            evaluator.load_predictions(self.predictions, set(self.ids))

    def test_source_group_must_not_cross_dev_test(self) -> None:
        rows = []
        for index, item_id in enumerate(("v1", "v2")):
            rows.append({
                "item_id": item_id, "source_group_id": "same-original", "course_id": "course-one",
                "split": ("DEV", "TEST")[index], "sampling_group": "clean",
                "source_kind": "natural", "stem": "stem",
                "option_a": "a", "option_b": "b", "option_c": "c", "option_d": "d", "correct_label": "A",
            })
        self._write_csv(self.manifest, evaluator.MANIFEST_FIELDS, rows)
        with self.assertRaisesRegex(evaluator.EvaluationError, "crosses DEV/TEST"):
            evaluator.load_manifest(self.manifest)

    @staticmethod
    def _strict_proposal_quota_fixture() -> list[dict[str, str]]:
        # Synthetic unit-test quota rows only; this is not thesis data or an evaluation result.
        course_totals = {
            "clean": (45, 45, 15, 30, 90),
            "spelling": (22, 23, 7, 8, 15),
            "grammar": (23, 22, 8, 7, 20),
            "logic": (30, 30, 10, 10, 20),
            "distractor": (30, 30, 10, 10, 30),
        }
        split_totals = {
            "clean": (30, 60), "spelling": (15, 30), "grammar": (15, 30),
            "logic": (20, 40), "distractor": (20, 40),
        }
        rows: list[dict[str, str]] = []
        for group, (course_one, course_two, course_one_dev, _course_two_dev, natural_count) in course_totals.items():
            dev_total, test_total = split_totals[group]
            per_course_split = {
                ("course-one", "DEV"): course_one_dev,
                ("course-two", "DEV"): dev_total - course_one_dev,
                ("course-one", "TEST"): course_one - course_one_dev,
                ("course-two", "TEST"): course_two - (dev_total - course_one_dev),
            }
            group_rows = []
            for (course_id, split), count in per_course_split.items():
                for _ in range(count):
                    index = len(rows) + len(group_rows) + 1
                    group_rows.append({
                        "item_id": f"fixture-{index}", "source_group_id": f"source-{index}",
                        "course_id": course_id, "split": split, "sampling_group": group,
                        "source_kind": "natural", "stem": "synthetic test fixture",
                    })
            for index, row in enumerate(group_rows):
                row["source_kind"] = "natural" if index < natural_count else "injected"
            rows.extend(group_rows)
        return rows

    def test_strict_proposal_checks_table_41_course_by_sampling_group_quotas(self) -> None:
        rows = self._strict_proposal_quota_fixture()
        evaluator.enforce_proposal_distribution(rows)

        # Preserve every row/column total while violating only the course × group cross-tab.
        one_clean = next(row for row in rows if row["course_id"] == "course-one" and row["sampling_group"] == "clean")
        two_spelling = next(row for row in rows if row["course_id"] == "course-two" and row["sampling_group"] == "spelling")
        one_clean["course_id"], two_spelling["course_id"] = "course-two", "course-one"
        with self.assertRaisesRegex(evaluator.EvaluationError, "course-by-primary-group quotas differ"):
            evaluator.enforce_proposal_distribution(rows)

    def test_strict_proposal_rejects_fixture_instead_of_calling_it_the_dataset(self) -> None:
        _, rows = evaluator.load_manifest(self.manifest)
        with self.assertRaisesRegex(evaluator.EvaluationError, "expected 300 items"):
            evaluator.enforce_proposal_distribution(rows)

    def test_independent_annotator_files_must_have_distinct_ids(self) -> None:
        with self.annotator_b.open("r", encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        for row in rows:
            row["annotator_id"] = "annotator-a"
        self._write_csv(self.annotator_b, (*evaluator.LABEL_FIELDS, "annotator_id"), rows)
        with self.assertRaisesRegex(evaluator.EvaluationError, "must have different"):
            evaluator.evaluate(
                self.manifest, self.annotator_a, self.annotator_b, self.gold,
                self.predictions, self.metadata, "TEST", 10, 1, False,
            )

    def test_run_metadata_template_cannot_be_used_as_a_result_record(self) -> None:
        template = Path(__file__).resolve().parents[1] / "templates" / "run-metadata.example.json"
        with self.assertRaisesRegex(evaluator.EvaluationError, "placeholder"):
            evaluator.load_run_metadata(template, "TEST")


if __name__ == "__main__":
    unittest.main()
