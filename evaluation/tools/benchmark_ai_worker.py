#!/usr/bin/env python3
"""Collect per-task latency and runtime metadata from a trusted private AI worker.

This is a measurement harness, not an evaluator. It does not create labels, score
predictions, or establish any proposal target. Input question text is sent only to
the operator-specified worker and is deliberately omitted from the output artifact.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

TERMINAL = {"succeeded", "failed", "cancelled"}


class WorkerRequestError(RuntimeError):
    pass


def read_inputs(path: Path) -> list[dict]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise WorkerRequestError(f"cannot read valid input JSON: {type(exc).__name__}") from exc
    if not isinstance(value, list) or not value:
        raise WorkerRequestError("input must be a non-empty JSON array of item_id/input objects")
    seen: set[str] = set()
    items: list[dict] = []
    for row in value:
        if not isinstance(row, dict):
            raise WorkerRequestError("every input row must be an object")
        item_id = row.get("item_id")
        question = row.get("input")
        if not isinstance(item_id, str) or not item_id.strip() or item_id in seen:
            raise WorkerRequestError("item_id must be non-empty and unique")
        if not isinstance(question, dict):
            raise WorkerRequestError(f"{item_id}: input must be an object")
        seen.add(item_id)
        items.append({"item_id": item_id, "input": question})
    return items


def _request_json(url: str, method: str, token: str, payload: dict | None, timeout: float) -> dict:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"X-Internal-Token": token, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read()
    except urllib.error.HTTPError as exc:
        raise WorkerRequestError(f"worker returned HTTP {exc.code}") from None
    except urllib.error.URLError as exc:
        raise WorkerRequestError(f"worker transport error: {type(exc.reason).__name__}") from None
    except (TimeoutError, OSError) as exc:
        raise WorkerRequestError(f"worker transport error: {type(exc).__name__}") from None
    try:
        value = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise WorkerRequestError("worker returned invalid JSON") from None
    if not isinstance(value, dict):
        raise WorkerRequestError("worker response must be a JSON object")
    return value


def run_item(item: dict, *, base_url: str, token: str, created_by: int,
             poll_seconds: float, task_timeout: float, request_timeout: float) -> dict:
    item_id = item["item_id"]
    started_at = datetime.now(timezone.utc).isoformat()
    started = time.monotonic()
    task_id = None
    try:
        submitted = _request_json(
            f"{base_url}/web/ai/tasks", "POST", token,
            {"taskType": "question_check", "createdBy": created_by,
             "inputJson": json.dumps(item["input"], ensure_ascii=False)},
            request_timeout,
        )
        task_id = submitted.get("taskId")
        if not isinstance(task_id, str) or not task_id.strip():
            raise WorkerRequestError("worker response did not include taskId")
        deadline = started + task_timeout
        while True:
            task = _request_json(
                f"{base_url}/web/ai/tasks/{urllib.parse.quote(task_id, safe='')}",
                "GET", token, None, request_timeout,
            )
            status = str(task.get("status", "")).lower()
            if status in TERMINAL:
                ended = time.monotonic()
                params = task.get("params") if isinstance(task.get("params"), dict) else {}
                usage = task.get("usage") if isinstance(task.get("usage"), dict) else {}
                provenance = params.get("prompt_provenance") if isinstance(params.get("prompt_provenance"), dict) else {}
                return {
                    "item_id": item_id,
                    "task_id": task_id,
                    "status": status,
                    "attempt_count": task.get("attemptCount"),
                    "error_code": task.get("errorCode"),
                    "started_at_utc": started_at,
                    "finished_at_utc": datetime.now(timezone.utc).isoformat(),
                    "wall_ms_client": round((ended - started) * 1000, 3),
                    "inference_ms_worker": task.get("inferenceMs"),
                    "model_name": task.get("modelName"),
                    "model_digest": task.get("modelDigest"),
                    "runtime_version": task.get("runtimeVersion"),
                    "node": task.get("node"),
                    "params": {key: params.get(key) for key in
                               ("mode", "rule_preflight", "num_ctx", "num_predict", "temperature", "seed", "prompt_version")},
                    "prompt_provenance": {key: provenance.get(key) for key in
                                           ("few_shot_count", "few_shot_source", "few_shot_item_ids",
                                            "few_shot_source_group_ids", "few_shot_dev_manifest_sha256", "prompt_sha256")},
                    "usage": {key: usage.get(key) for key in
                              ("prompt_tokens", "eval_tokens", "eval_duration_ms", "total_duration_ms", "done_reason")},
                }
            if not status:
                raise WorkerRequestError("worker task response has no status")
            if time.monotonic() >= deadline:
                raise WorkerRequestError("task polling timeout")
            time.sleep(poll_seconds)
    except Exception as exc:
        return {
            "item_id": item_id,
            "task_id": task_id,
            "status": "client_error",
            "error_code": type(exc).__name__,
            "error_class": type(exc).__name__,
            "started_at_utc": started_at,
            "finished_at_utc": datetime.now(timezone.utc).isoformat(),
            "wall_ms_client": round((time.monotonic() - started) * 1000, 3),
        }


def percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    position = (len(ordered) - 1) * quantile
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    return ordered[lower] + (ordered[upper] - ordered[lower]) * (position - lower)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True, help="trusted private worker base URL, e.g. https://worker.internal/api")
    parser.add_argument("--input", type=Path, required=True, help="private JSON array: [{item_id, input}, ...]")
    parser.add_argument("--out", type=Path, required=True, help="write the raw timing artifact to approved private storage")
    parser.add_argument("--created-by", type=int, required=True, help="existing worker DB admin_id for task ownership")
    parser.add_argument("--max-inflight", type=int, default=1, help="number of simultaneous worker tasks (1–16)")
    parser.add_argument("--poll-seconds", type=float, default=1.5)
    parser.add_argument("--task-timeout-seconds", type=float, default=900)
    parser.add_argument("--request-timeout-seconds", type=float, default=30)
    parser.add_argument("--acknowledge-private-worker", action="store_true",
                        help="confirm that private question text may be sent to this exact trusted endpoint")
    args = parser.parse_args(argv)
    base = args.base_url.rstrip("/")
    parsed = urllib.parse.urlsplit(base)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or parsed.query or parsed.fragment:
        parser.error("--base-url must be an http(s) origin/base path without query or fragment")
    if not args.acknowledge_private_worker:
        parser.error("pass --acknowledge-private-worker only after verifying the worker is a trusted private endpoint")
    if args.created_by < 1:
        parser.error("--created-by must be a positive existing admin_id")
    if not 1 <= args.max_inflight <= 16:
        parser.error("--max-inflight must be between 1 and 16")
    if min(args.poll_seconds, args.task_timeout_seconds, args.request_timeout_seconds) <= 0:
        parser.error("poll and timeout values must be positive")
    token = os.environ.get("AI_INTERNAL_TOKEN", "").strip()
    if len(token.encode("utf-8")) < 32:
        parser.error("AI_INTERNAL_TOKEN must be provided in the environment; it is never written to the artifact")
    try:
        items = read_inputs(args.input)
    except WorkerRequestError as exc:
        parser.error(str(exc))

    measurements: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.max_inflight) as executor:
        futures = [executor.submit(
            run_item, item, base_url=base, token=token, created_by=args.created_by,
            poll_seconds=args.poll_seconds, task_timeout=args.task_timeout_seconds,
            request_timeout=args.request_timeout_seconds,
        ) for item in items]
        for future in concurrent.futures.as_completed(futures):
            row = future.result()
            measurements.append(row)
            print(f"{row['item_id']}: {row['status']} ({row.get('wall_ms_client')} ms)")

    measurements.sort(key=lambda row: row["item_id"])
    latencies = [float(row["wall_ms_client"]) for row in measurements if row.get("wall_ms_client") is not None]
    successes = [row for row in measurements if row["status"] == "succeeded"]
    report = {
        "record_type": "ai_worker_latency_measurement_not_evaluation_result",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "input_sha256": hashlib.sha256(args.input.read_bytes()).hexdigest(),
        "input_item_count": len(items),
        "task_type": "question_check",
        "max_inflight": args.max_inflight,
        "succeeded_count": len(successes),
        "non_success_count": len(measurements) - len(successes),
        "client_wall_ms_summary": {
            "min": min(latencies) if latencies else None,
            "p50": percentile(latencies, 0.50),
            "p95": percentile(latencies, 0.95),
            "max": max(latencies) if latencies else None,
        },
        "measurements": measurements,
        "notes": "Timing only; no labels, detection metrics, suggestion-quality scores, or proposal-target judgement are produced.",
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote timing-only snapshot to {args.out}; it is not an E1–E8 quality result.")
    return 0 if report["non_success_count"] == 0 else 2


if __name__ == "__main__":
    sys.exit(main())
