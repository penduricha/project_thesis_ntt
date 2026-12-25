from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import benchmark_ai_worker as benchmark  # noqa: E402


class BenchmarkAiWorkerHarnessTest(unittest.TestCase):
    def test_reads_opaque_item_ids_without_mutating_prompt_input(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "private-input.json"
            path.write_text(json.dumps([{"item_id": "opaque-1", "input": {"stem": "private"}}]), encoding="utf-8")
            rows = benchmark.read_inputs(path)
        self.assertEqual(rows, [{"item_id": "opaque-1", "input": {"stem": "private"}}])

    def test_rejects_duplicate_item_ids_before_any_worker_request(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "private-input.json"
            row = {"item_id": "opaque-1", "input": {"stem": "private"}}
            path.write_text(json.dumps([row, row]), encoding="utf-8")
            with self.assertRaisesRegex(benchmark.WorkerRequestError, "unique"):
                benchmark.read_inputs(path)

    def test_percentiles_are_interpolated_and_empty_is_not_zero(self) -> None:
        self.assertEqual(benchmark.percentile([], 0.95), None)
        self.assertEqual(benchmark.percentile([10.0, 20.0, 30.0], 0.5), 20.0)
        self.assertEqual(benchmark.percentile([10.0, 20.0], 0.95), 19.5)


if __name__ == "__main__":
    unittest.main()
