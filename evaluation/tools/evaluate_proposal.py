#!/usr/bin/env python3
"""Reproducible evaluator for the proposal's four issue classes.

This tool consumes private, human-annotated CSV files. It never creates gold labels and
must not be run against the synthetic demo labels as if they were expert annotations.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import random
import re
import sys
from datetime import datetime
from collections import Counter, defaultdict
from pathlib import Path
from typing import Iterable

ISSUES = ("spelling", "grammar", "logic", "distractor")
PRIMARY_GROUPS = ("clean", *ISSUES)
MANIFEST_FIELDS = (
    "item_id", "source_group_id", "course_id", "split", "sampling_group", "source_kind",
    "stem", "option_a", "option_b", "option_c", "option_d", "correct_label",
)
LABEL_FIELDS = ("item_id", *ISSUES)
LABEL_REQUIRED_FIELDS = ("item_id", "spelling", "logic", "distractor")
PREDICTION_FIELDS = ("item_id", "issue_type", "predicted")
METADATA_REQUIRED = ("scenario_id", "run_id", "timestamp_utc", "code_commit",
                     "dataset_version", "platform", "split", "seed")


class EvaluationError(ValueError):
    pass


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def read_csv(path: Path, required_fields: Iterable[str]) -> list[dict[str, str]]:
    try:
        with path.open("r", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if reader.fieldnames is None:
                raise EvaluationError(f"{path}: CSV has no header")
            missing = set(required_fields) - set(reader.fieldnames)
            if missing:
                raise EvaluationError(f"{path}: missing columns: {', '.join(sorted(missing))}")
            rows = list(reader)
    except OSError as exc:
        raise EvaluationError(f"cannot read {path}: {exc}") from exc
    if not rows:
        raise EvaluationError(f"{path}: no data rows")
    return rows


def cell(row: dict[str, str], field: str) -> str:
    return (row.get(field) or "").strip()


def canonical_issue_type(value: str) -> str:
    normalized = (value or "").strip().lower()
    return "grammar" if normalized == "presentation" else normalized


def parse_binary(value: str, where: str) -> int:
    normalized = (value or "").strip()
    if normalized not in ("0", "1"):
        raise EvaluationError(f"{where}: expected 0 or 1, got {value!r}")
    return int(normalized)


def load_manifest(path: Path) -> tuple[dict[str, dict], list[dict]]:
    rows = read_csv(path, MANIFEST_FIELDS)
    by_id: dict[str, dict] = {}
    groups: dict[str, set[str]] = defaultdict(set)
    for index, row in enumerate(rows, start=2):
        item_id = cell(row, "item_id")
        group_id = cell(row, "source_group_id")
        course_id = cell(row, "course_id")
        split = cell(row, "split").upper()
        sampling_group = cell(row, "sampling_group").lower()
        source_kind = cell(row, "source_kind").lower()
        if not item_id or item_id in by_id:
            raise EvaluationError(f"{path}:{index}: item_id is empty or duplicated: {item_id!r}")
        if not group_id:
            raise EvaluationError(f"{path}:{index}: source_group_id is required")
        if not course_id:
            raise EvaluationError(f"{path}:{index}: course_id is required")
        if split not in ("DEV", "TEST"):
            raise EvaluationError(f"{path}:{index}: split must be DEV or TEST")
        if sampling_group not in PRIMARY_GROUPS:
            raise EvaluationError(f"{path}:{index}: invalid sampling_group {sampling_group!r}")
        if source_kind not in ("natural", "injected"):
            raise EvaluationError(f"{path}:{index}: source_kind must be natural or injected")
        if cell(row, "correct_label").upper() not in ("A", "B", "C", "D"):
            raise EvaluationError(f"{path}:{index}: correct_label must be A, B, C, or D")
        for field in ("stem", "option_a", "option_b", "option_c", "option_d"):
            if not cell(row, field):
                raise EvaluationError(f"{path}:{index}: {field} must not be empty")
        row["item_id"] = item_id
        row["source_group_id"] = group_id
        row["course_id"] = course_id
        row["split"] = split
        row["sampling_group"] = sampling_group
        row["source_kind"] = source_kind
        by_id[item_id] = row
        groups[group_id].add(split)
    leaked = sorted(group_id for group_id, splits in groups.items() if len(splits) != 1)
    if leaked:
        raise EvaluationError("source_group_id crosses DEV/TEST split: " + ", ".join(leaked))
    return by_id, rows


def read_label_rows(path: Path) -> list[dict[str, str]]:
    rows = read_csv(path, LABEL_REQUIRED_FIELDS)
    headers = set(rows[0])
    if "grammar" not in headers and "presentation" not in headers:
        raise EvaluationError(f"{path}: missing columns: grammar (or legacy presentation)")
    return rows


def load_annotator_id(path: Path) -> str:
    rows = read_label_rows(path)
    annotator_ids = {cell(row, "annotator_id") for row in rows}
    if "" in annotator_ids or len(annotator_ids) != 1:
        raise EvaluationError(f"{path}: every row must use one consistent, non-empty pseudonymous annotator_id")
    return next(iter(annotator_ids))


def load_labels(path: Path, item_ids: set[str], *, require_annotator_id: bool = False) -> dict[str, dict[str, int]]:
    rows = read_label_rows(path)
    if require_annotator_id:
        annotator_ids = {cell(row, "annotator_id") for row in rows}
        if "" in annotator_ids or len(annotator_ids) != 1:
            raise EvaluationError(f"{path}: every row must use one consistent, non-empty pseudonymous annotator_id")
    result: dict[str, dict[str, int]] = {}
    for index, row in enumerate(rows, start=2):
        item_id = cell(row, "item_id")
        if item_id not in item_ids:
            raise EvaluationError(f"{path}:{index}: unknown item_id {item_id!r}")
        if item_id in result:
            raise EvaluationError(f"{path}:{index}: duplicate annotation for {item_id!r}")
        labels = {
            issue: parse_binary(row[issue], f"{path}:{index}:{issue}")
            for issue in ("spelling", "logic", "distractor")
        }
        grammar_values = [
            parse_binary(row[issue], f"{path}:{index}:{issue}")
            for issue in ("grammar", "presentation")
            if issue in row
        ]
        labels["grammar"] = max(grammar_values)
        result[item_id] = labels
    missing = item_ids - result.keys()
    if missing:
        raise EvaluationError(f"{path}: missing annotations for {len(missing)} items")
    return result


def load_predictions(path: Path, item_ids: set[str]) -> dict[tuple[str, str], int]:
    rows = read_csv(path, PREDICTION_FIELDS)
    result: dict[tuple[str, str], int] = {}
    for index, row in enumerate(rows, start=2):
        item_id = cell(row, "item_id")
        raw_issue = cell(row, "issue_type")
        issue = canonical_issue_type(raw_issue)
        if item_id not in item_ids:
            raise EvaluationError(f"{path}:{index}: unknown item_id {item_id!r}")
        if issue == "style":
            continue
        if issue not in ISSUES:
            raise EvaluationError(f"{path}:{index}: unsupported issue_type {raw_issue!r}")
        key = (item_id, issue)
        if key in result:
            raise EvaluationError(f"{path}:{index}: duplicate prediction for {item_id!r}/{issue}")
        result[key] = parse_binary(row["predicted"], f"{path}:{index}:predicted")
    expected = {(item_id, issue) for item_id in item_ids for issue in ISSUES}
    missing = expected - result.keys()
    extra = result.keys() - expected
    if missing or extra:
        raise EvaluationError(
            f"{path}: prediction matrix must contain each selected item × issue exactly once "
            f"(missing={len(missing)}, extra={len(extra)})"
        )
    return result


def enforce_proposal_distribution(manifest: list[dict]) -> None:
    if len(manifest) != 300:
        raise EvaluationError(f"strict proposal check: expected 300 items, found {len(manifest)}")
    split_counts = Counter(row["split"] for row in manifest)
    if split_counts != Counter({"DEV": 100, "TEST": 200}):
        raise EvaluationError(f"strict proposal check: expected DEV=100 and TEST=200, found {dict(split_counts)}")
    groups = Counter(row["sampling_group"] for row in manifest)
    expected = Counter({"clean": 90, "spelling": 45, "grammar": 45, "logic": 60, "distractor": 60})
    if groups != expected:
        raise EvaluationError(f"strict proposal check: expected primary groups {dict(expected)}, found {dict(groups)}")
    expected_by_split = {
        ("DEV", "clean"): 30, ("DEV", "spelling"): 15, ("DEV", "grammar"): 15,
        ("DEV", "logic"): 20, ("DEV", "distractor"): 20,
        ("TEST", "clean"): 60, ("TEST", "spelling"): 30, ("TEST", "grammar"): 30,
        ("TEST", "logic"): 40, ("TEST", "distractor"): 40,
    }
    actual_by_split = Counter((row["split"], row["sampling_group"]) for row in manifest)
    if actual_by_split != Counter(expected_by_split):
        raise EvaluationError(f"strict proposal check: split-by-group quotas differ: {dict(actual_by_split)}")
    courses = Counter(row["course_id"] for row in manifest)
    if len(courses) != 2 or sorted(courses.values()) != [150, 150]:
        raise EvaluationError(f"strict proposal check: expected two courses with 150 items each, found {dict(courses)}")

    # Table 4.1 specifies the primary-group quota per course, not only 150 items
    # per course. Course IDs are intentionally opaque, so either assignment of
    # the two table columns to the IDs is accepted.
    course_group_counts = {
        course_id: Counter(row["sampling_group"] for row in manifest if row["course_id"] == course_id)
        for course_id in courses
    }
    course_one = Counter({"clean": 45, "spelling": 22, "grammar": 23, "logic": 30, "distractor": 30})
    course_two = Counter({"clean": 45, "spelling": 23, "grammar": 22, "logic": 30, "distractor": 30})
    profiles = list(course_group_counts.values())
    if not (profiles[0] == course_one and profiles[1] == course_two
            or profiles[0] == course_two and profiles[1] == course_one):
        actual = {course_id: dict(counts) for course_id, counts in course_group_counts.items()}
        raise EvaluationError(
            "strict proposal check: course-by-primary-group quotas differ from Table 4.1 "
            f"(expected profiles {dict(course_one)} and {dict(course_two)} in either course-ID order, found {actual})"
        )

    sources = Counter((row["sampling_group"], row["source_kind"]) for row in manifest)
    expected_sources = Counter({
        ("clean", "natural"): 90,
        ("spelling", "natural"): 15, ("spelling", "injected"): 30,
        ("grammar", "natural"): 20, ("grammar", "injected"): 25,
        ("logic", "natural"): 20, ("logic", "injected"): 40,
        ("distractor", "natural"): 30, ("distractor", "injected"): 30,
    })
    if sources != expected_sources:
        raise EvaluationError(f"strict proposal check: source-kind quotas differ: {dict(sources)}")


def confusion(gold: list[int], predicted: list[int]) -> dict[str, int | float]:
    tp = sum(g == 1 and p == 1 for g, p in zip(gold, predicted))
    fp = sum(g == 0 and p == 1 for g, p in zip(gold, predicted))
    fn = sum(g == 1 and p == 0 for g, p in zip(gold, predicted))
    tn = sum(g == 0 and p == 0 for g, p in zip(gold, predicted))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn,
            "precision": precision, "recall": recall, "f1": f1,
            "support": tp + fn, "predicted_positive": tp + fp}


def wilson_interval(successes: int, trials: int, z: float = 1.959963984540054) -> list[float] | None:
    if trials == 0:
        return None
    p = successes / trials
    z2 = z * z
    denominator = 1 + z2 / trials
    center = (p + z2 / (2 * trials)) / denominator
    margin = z * math.sqrt((p * (1 - p) / trials) + z2 / (4 * trials * trials)) / denominator
    return [max(0.0, center - margin), min(1.0, center + margin)]


def cohen_kappa(first: list[int], second: list[int]) -> dict[str, float | int | None]:
    if len(first) != len(second) or not first:
        raise EvaluationError("Cohen's kappa needs two non-empty, equally sized label vectors")
    n = len(first)
    observed = sum(a == b for a, b in zip(first, second)) / n
    first_one = sum(first) / n
    second_one = sum(second) / n
    expected = first_one * second_one + (1 - first_one) * (1 - second_one)
    kappa = None if math.isclose(expected, 1.0) else (observed - expected) / (1 - expected)
    return {"n": n, "observed_agreement": observed, "expected_agreement": expected, "kappa": kappa}


def macro_f1_for_items(item_ids: list[str], gold: dict[str, dict[str, int]],
                       predictions: dict[tuple[str, str], int]) -> float:
    scores = []
    for issue in ISSUES:
        result = confusion([gold[item][issue] for item in item_ids],
                           [predictions[(item, issue)] for item in item_ids])
        scores.append(float(result["f1"]))
    return sum(scores) / len(scores)


def percentile(values: list[float], quantile: float) -> float:
    ordered = sorted(values)
    position = (len(ordered) - 1) * quantile
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[lower]
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def bootstrap_group_samples(item_ids: list[str], manifest_by_id: dict[str, dict],
                            iterations: int, seed: int) -> list[list[str]]:
    members: dict[str, list[str]] = defaultdict(list)
    for item_id in item_ids:
        members[manifest_by_id[item_id]["source_group_id"]].append(item_id)
    group_ids = sorted(members)
    if not group_ids:
        raise EvaluationError("cannot bootstrap an empty split")
    rng = random.Random(seed)
    samples = []
    for _ in range(iterations):
        chosen = [rng.choice(group_ids) for _ in group_ids]
        samples.append([item_id for group_id in chosen for item_id in members[group_id]])
    return samples


def exact_mcnemar(b: int, c: int) -> float:
    """Two-sided exact binomial p-value for paired correctness discordances."""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, k) for k in range(min(b, c) + 1)) / (2 ** n)
    return min(1.0, 2 * tail)


def mcnemar_report(item_ids: list[str], gold: dict[str, dict[str, int]],
                   first: dict[tuple[str, str], int], second: dict[tuple[str, str], int]) -> dict:
    def one(issue: str | None) -> dict:
        pairs = [(item, label) for item in item_ids for label in (ISSUES if issue is None else (issue,))]
        b = c = 0
        for item, label in pairs:
            correct_first = first[(item, label)] == gold[item][label]
            correct_second = second[(item, label)] == gold[item][label]
            if correct_first and not correct_second:
                b += 1
            elif correct_second and not correct_first:
                c += 1
        return {"paired_decisions": len(pairs), "first_only_correct": b,
                "second_only_correct": c, "discordant": b + c,
                "two_sided_exact_p": exact_mcnemar(b, c)}
    return {"pooled_item_issue": one(None), "by_issue": {issue: one(issue) for issue in ISSUES}}


def load_run_metadata(path: Path, requested_split: str) -> dict:
    try:
        metadata = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EvaluationError(f"cannot read valid metadata JSON {path}: {exc}") from exc
    if not isinstance(metadata, dict):
        raise EvaluationError("run metadata must be a JSON object")
    string_fields = set(METADATA_REQUIRED) - {"seed"}
    missing = [key for key in string_fields if not isinstance(metadata.get(key), str) or not metadata[key].strip()]
    if "seed" not in metadata:
        missing.append("seed")
    if missing:
        raise EvaluationError("run metadata missing or invalid: " + ", ".join(sorted(missing)))
    if "NOT_A_RESULT" in str(metadata) or "REPLACE_" in str(metadata):
        raise EvaluationError("run metadata still contains a template placeholder")
    if metadata["split"].upper() != requested_split:
        raise EvaluationError(f"metadata split {metadata['split']!r} does not match requested {requested_split}")
    if not re.fullmatch(r"[0-9a-fA-F]{7,64}", str(metadata["code_commit"])):
        raise EvaluationError("metadata code_commit must be a 7–64 character Git commit hash")
    if type(metadata["seed"]) is not int or metadata["seed"] < 0:
        raise EvaluationError("metadata seed must be a non-negative integer")
    try:
        timestamp = datetime.fromisoformat(str(metadata["timestamp_utc"]).replace("Z", "+00:00"))
    except ValueError as exc:
        raise EvaluationError("metadata timestamp_utc must be an ISO-8601 timestamp") from exc
    if timestamp.tzinfo is None or timestamp.utcoffset() is None:
        raise EvaluationError("metadata timestamp_utc must include a timezone")
    return metadata


def evaluate(manifest_path: Path, annotator_a_path: Path, annotator_b_path: Path,
             gold_path: Path, predictions_path: Path, metadata_path: Path,
             split: str, iterations: int, seed: int, strict_proposal: bool,
             compare_path: Path | None = None) -> dict:
    manifest_by_id, manifest = load_manifest(manifest_path)
    item_ids_all = set(manifest_by_id)
    if strict_proposal:
        enforce_proposal_distribution(manifest)

    annotator_a_id = load_annotator_id(annotator_a_path)
    annotator_b_id = load_annotator_id(annotator_b_path)
    if annotator_a_id == annotator_b_id:
        raise EvaluationError("annotator_a and annotator_b must have different pseudonymous annotator_id values")
    annotator_a = load_labels(annotator_a_path, item_ids_all, require_annotator_id=True)
    annotator_b = load_labels(annotator_b_path, item_ids_all, require_annotator_id=True)
    gold = load_labels(gold_path, item_ids_all)
    selected_split = split.upper()
    if selected_split not in ("DEV", "TEST", "ALL"):
        raise EvaluationError("split must be DEV, TEST, or ALL")
    selected_ids = sorted(item_id for item_id, row in manifest_by_id.items()
                          if selected_split == "ALL" or row["split"] == selected_split)
    if not selected_ids:
        raise EvaluationError(f"manifest has no items in split {selected_split}")
    predictions = load_predictions(predictions_path, set(selected_ids))

    metadata = load_run_metadata(metadata_path, selected_split)

    agreement = {
        issue: cohen_kappa([annotator_a[item][issue] for item in sorted(item_ids_all)],
                           [annotator_b[item][issue] for item in sorted(item_ids_all)])
        for issue in ISSUES
    }
    for issue_metrics in agreement.values():
        kappa = issue_metrics["kappa"]
        issue_metrics["proposal_target_at_least_0_70_met"] = kappa is not None and kappa >= 0.70
    per_issue = {
        issue: confusion([gold[item][issue] for item in selected_ids],
                         [predictions[(item, issue)] for item in selected_ids])
        for issue in ISSUES
    }
    total_counts = {key: sum(int(per_issue[issue][key]) for issue in ISSUES)
                    for key in ("tp", "fp", "fn", "tn")}
    total = confusion_from_counts(total_counts)

    clean_ids = [item for item in selected_ids if not any(gold[item][issue] for issue in ISSUES)]
    clean_false_alarms = sum(any(predictions[(item, issue)] for issue in ISSUES) for item in clean_ids)
    far = clean_false_alarms / len(clean_ids) if clean_ids else None

    samples = bootstrap_group_samples(selected_ids, manifest_by_id, iterations, seed)
    bootstrap_values = [macro_f1_for_items(sample, gold, predictions) for sample in samples]
    macro_ci = [percentile(bootstrap_values, 0.025), percentile(bootstrap_values, 0.975)]

    compare_metrics = None
    if compare_path is not None:
        comparison = load_predictions(compare_path, set(selected_ids))
        delta_samples = [macro_f1_for_items(sample, gold, predictions)
                         - macro_f1_for_items(sample, gold, comparison)
                         for sample in samples]
        compare_metrics = {
            "comparison_prediction_sha256": sha256_file(compare_path),
            "macro_f1_delta_first_minus_comparison":
                macro_f1_for_items(selected_ids, gold, predictions)
                - macro_f1_for_items(selected_ids, gold, comparison),
            "paired_group_bootstrap_95_ci": [percentile(delta_samples, 0.025), percentile(delta_samples, 0.975)],
            "mcnemar_exact": mcnemar_report(selected_ids, gold, predictions, comparison),
        }

    by_source_kind = {}
    for source_kind in ("natural", "injected"):
        kind_ids = [item for item in selected_ids if manifest_by_id[item]["source_kind"] == source_kind]
        if not kind_ids:
            continue
        by_source_kind[source_kind] = {
            issue: confusion([gold[item][issue] for item in kind_ids],
                             [predictions[(item, issue)] for item in kind_ids])
            for issue in ISSUES
        }

    hashes = {
        "manifest_sha256": sha256_file(manifest_path),
        "annotator_a_sha256": sha256_file(annotator_a_path),
        "annotator_b_sha256": sha256_file(annotator_b_path),
        "adjudicated_gold_sha256": sha256_file(gold_path),
        "predictions_sha256": sha256_file(predictions_path),
        "metadata_sha256": sha256_file(metadata_path),
    }
    return {
        "status": "computed_from_supplied_inputs",
        "metadata": metadata,
        "input_hashes": hashes,
        "dataset": {
            "item_count": len(manifest),
            "split_counts": dict(Counter(row["split"] for row in manifest)),
            "primary_group_counts": dict(Counter(row["sampling_group"] for row in manifest)),
            "course_counts": dict(Counter(row["course_id"] for row in manifest)),
            "course_by_primary_group": {
                course_id: dict(Counter(row["sampling_group"] for row in manifest if row["course_id"] == course_id))
                for course_id in sorted({row["course_id"] for row in manifest})
            },
            "scored_split": selected_split,
            "scored_item_count": len(selected_ids),
            "source_kind_counts_in_scored_split": dict(Counter(manifest_by_id[item]["source_kind"] for item in selected_ids)),
        },
        "inter_annotator_agreement_all_items_before_adjudication": agreement,
        "results": {
            "per_issue": per_issue,
            "macro_f1": sum(float(per_issue[issue]["f1"]) for issue in ISSUES) / len(ISSUES),
            "macro_f1_source_group_bootstrap_95_ci": macro_ci,
            "micro": total,
            "clean_question_false_alarm_rate": {
                "false_alarm_questions": clean_false_alarms,
                "clean_questions": len(clean_ids),
                "estimate": far,
                "wilson_95_ci": wilson_interval(clean_false_alarms, len(clean_ids)),
            },
            "by_source_kind": by_source_kind,
            "comparison": compare_metrics,
        },
        "bootstrap": {"iterations": iterations, "seed": seed, "resampling_unit": "source_group_id"},
    }


def confusion_from_counts(counts: dict[str, int]) -> dict[str, int | float]:
    tp, fp, fn, tn = (counts[key] for key in ("tp", "fp", "fn", "tn"))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * tp / (2 * tp + fp + fn) if 2 * tp + fp + fn else 0.0
    return {**counts, "precision": precision, "recall": recall, "f1": f1,
            "support": tp + fn, "predicted_positive": tp + fp}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--annotator-a", type=Path, required=True)
    parser.add_argument("--annotator-b", type=Path, required=True)
    parser.add_argument("--adjudicated-gold", type=Path, required=True)
    parser.add_argument("--predictions", type=Path, required=True)
    parser.add_argument("--metadata", type=Path, required=True)
    parser.add_argument("--split", choices=("DEV", "TEST", "ALL"), default="TEST")
    parser.add_argument("--compare-predictions", type=Path)
    parser.add_argument("--bootstrap-iterations", type=int, default=1000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--strict-proposal", action="store_true",
                        help="require all Table 4.1 quotas, including course × group, split × group, and source-kind cells")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.bootstrap_iterations < 1:
        parser.error("--bootstrap-iterations must be at least 1")
    try:
        result = evaluate(args.manifest, args.annotator_a, args.annotator_b,
                          args.adjudicated_gold, args.predictions, args.metadata,
                          args.split, args.bootstrap_iterations, args.seed,
                          args.strict_proposal, args.compare_predictions)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (EvaluationError, OSError) as exc:
        parser.error(str(exc))
    print(f"Wrote {args.out} ({result['dataset']['scored_item_count']} scored items; "
          f"not evidence of expert validity unless the supplied inputs are valid and provenance is reviewed).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
