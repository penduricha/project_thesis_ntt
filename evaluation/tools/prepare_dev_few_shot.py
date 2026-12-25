#!/usr/bin/env python3
"""Build a private few-shot prompt file from explicitly selected DEV manifest rows."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from evaluate_proposal import EvaluationError, load_manifest, sha256_file

INPUT_FIELDS = ("stem", "option_a", "option_b", "option_c", "option_d", "correct_label")
OUTPUT_FIELDS = {"analysis", "has_issue", "suggested_difficulty", "suggestions"}
ANALYSIS_FIELDS = {"self_solve_reasoning", "predicted_answer", "matches_correct_label"}
SUGGESTION_FIELDS = {"issue_type", "severity", "target_field", "original_text", "proposed_text", "explanation"}
VALID_ISSUES = {"spelling", "grammar", "logic", "distractor", "key_doubt"}
VALID_TARGETS = {"question", "stem", "option_a", "option_b", "option_c", "option_d"}
VALID_SEVERITIES = {"low", "medium", "high"}


def validate_output(item_id: str, output: object) -> dict:
    if not isinstance(output, dict) or set(output) != OUTPUT_FIELDS:
        raise EvaluationError(f"{item_id}: output must contain exactly the question_check schema fields")
    analysis = output.get("analysis")
    if not isinstance(analysis, dict) or set(analysis) != ANALYSIS_FIELDS:
        raise EvaluationError(f"{item_id}: analysis must contain exactly the question_check schema fields")
    predicted = analysis["predicted_answer"]
    if (not isinstance(analysis["self_solve_reasoning"], str)
            or type(analysis["matches_correct_label"]) is not bool
            or not (predicted is None or (isinstance(predicted, str) and predicted in {"A", "B", "C", "D"}))):
        raise EvaluationError(f"{item_id}: analysis contains an invalid value")
    if type(output["has_issue"]) is not bool or not isinstance(output["suggestions"], list):
        raise EvaluationError(f"{item_id}: has_issue must be boolean and suggestions must be an array")
    difficulty = output["suggested_difficulty"]
    if difficulty is not None and (type(difficulty) is not int or difficulty not in range(1, 6)):
        raise EvaluationError(f"{item_id}: suggested_difficulty must be null or an integer from 1 to 5")
    if len(output["suggestions"]) > 8:
        raise EvaluationError(f"{item_id}: output has more than 8 suggestions")

    normalized = dict(output)
    normalized["analysis"] = dict(analysis)
    normalized["suggestions"] = []
    for index, suggestion in enumerate(output["suggestions"], start=1):
        if not isinstance(suggestion, dict) or set(suggestion) != SUGGESTION_FIELDS:
            raise EvaluationError(f"{item_id}: suggestion {index} must contain exactly the schema fields")
        issue = str(suggestion["issue_type"]).strip().lower()
        if issue == "presentation":
            issue = "grammar"
        if issue not in VALID_ISSUES:
            raise EvaluationError(f"{item_id}: suggestion {index} has an unsupported issue_type")
        severity = str(suggestion["severity"]).strip().lower()
        target = str(suggestion["target_field"]).strip().lower()
        if severity not in VALID_SEVERITIES or target not in VALID_TARGETS:
            raise EvaluationError(f"{item_id}: suggestion {index} has an invalid severity or target_field")
        if (suggestion["original_text"] is not None and not isinstance(suggestion["original_text"], str)
                or suggestion["proposed_text"] is not None and not isinstance(suggestion["proposed_text"], str)
                or not isinstance(suggestion["explanation"], str)):
            raise EvaluationError(f"{item_id}: suggestion {index} has an invalid text field")
        normalized["suggestions"].append({
            **suggestion, "issue_type": issue, "severity": severity, "target_field": target,
        })
    return normalized


def prepare(manifest_path: Path, spec_path: Path, count: int) -> dict:
    by_id, _ = load_manifest(manifest_path)
    try:
        spec = json.loads(spec_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EvaluationError(f"cannot read valid few-shot specification {spec_path}: {exc}") from exc
    if not isinstance(spec, list) or len(spec) != count:
        raise EvaluationError(f"few-shot specification must be an array of exactly {count} examples")

    output: list[dict] = []
    used_ids: set[str] = set()
    used_groups: set[str] = set()
    for row in spec:
        if not isinstance(row, dict):
            raise EvaluationError("each few-shot specification row must be an object")
        item_id = str(row.get("item_id", "")).strip()
        if not item_id or item_id in used_ids:
            raise EvaluationError(f"empty or duplicate few-shot item_id: {item_id!r}")
        manifest_row = by_id.get(item_id)
        if manifest_row is None:
            raise EvaluationError(f"few-shot item_id does not exist in manifest: {item_id!r}")
        if manifest_row["split"] != "DEV":
            raise EvaluationError(f"few-shot item {item_id!r} is in {manifest_row['split']}, not DEV")
        source_group_id = manifest_row["source_group_id"]
        if source_group_id in used_groups:
            raise EvaluationError(f"few-shot examples must come from distinct source groups: {source_group_id!r}")
        normalized_output = validate_output(item_id, row.get("output"))

        question = {field: manifest_row[field] for field in INPUT_FIELDS}
        output.append({
            "item_id": item_id,
            "source_group_id": source_group_id,
            "split": "DEV",
            "input": question,
            "output": normalized_output,
        })
        used_ids.add(item_id)
        used_groups.add(source_group_id)
    return {
        "format_version": 1,
        "requested_count": count,
        "source_split": "DEV",
        "manifest_sha256": sha256_file(manifest_path),
        "examples": output,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--spec", type=Path, required=True,
                        help="private JSON array of item_id plus expert-curated output object")
    parser.add_argument("--count", type=int, choices=(3, 5), required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    try:
        examples = prepare(args.manifest, args.spec, args.count)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(examples, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (EvaluationError, OSError) as exc:
        parser.error(str(exc))
    print(f"Prepared {len(examples)} prompt examples from DEV only; no TEST rows or metrics were produced.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
