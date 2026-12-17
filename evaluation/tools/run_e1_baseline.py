#!/usr/bin/env python3
"""Run the Java E1 checker against a selected split of a private manifest CSV."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from evaluate_proposal import EvaluationError, load_manifest

ROOT = Path(__file__).resolve().parents[2]
GRADLE_WRAPPER = ROOT / "be-server-ai" / "gradlew"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--split", choices=("DEV", "TEST", "ALL"), default="TEST")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        by_id, rows = load_manifest(args.manifest)
        selected = [row for row in rows if args.split == "ALL" or row["split"] == args.split]
        if not selected:
            raise EvaluationError(f"manifest has no items in {args.split} split")
        if not GRADLE_WRAPPER.is_file():
            raise EvaluationError(f"Gradle wrapper not found: {GRADLE_WRAPPER}")
        questions = [{
            "item_id": row["item_id"],
            "stem": row["stem"],
            "option_a": row["option_a"],
            "option_b": row["option_b"],
            "option_c": row["option_c"],
            "option_d": row["option_d"],
            "correct_label": row["correct_label"],
        } for row in selected]
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="ntt-e1-") as temp_dir:
            input_json = Path(temp_dir) / "questions.json"
            input_json.write_text(json.dumps(questions, ensure_ascii=False), encoding="utf-8")
            command = [
                str(GRADLE_WRAPPER), "-p", str(ROOT / "be-server-ai"),
                "runE1Baseline", "--no-daemon",
                f"-Pe1Input={input_json}", f"-Pe1Output={args.out.resolve()}",
            ]
            subprocess.run(command, cwd=ROOT, check=True)
        print(f"Generated E1 predictions for {len(by_id) if args.split == 'ALL' else len(selected)} manifest items in {args.split}.")
        print("Predictions are not evaluation results; supply expert annotations and run evaluate_proposal.py.")
        return 0
    except (EvaluationError, OSError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))
    return 2


if __name__ == "__main__":
    sys.exit(main())
