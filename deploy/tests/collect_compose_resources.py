#!/usr/bin/env python3
"""Read-only snapshot of Docker Compose resource configuration and live usage.

This records one point-in-time snapshot only. It does not start/stop services,
apply limits, or decide whether the proposal's RAM/CPU target was met.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import platform
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SIZE_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*([KMGT]?i?B)\s*$", re.IGNORECASE)


def parse_size_bytes(value: str) -> int:
    match = SIZE_RE.fullmatch(value or "")
    if not match:
        raise ValueError(f"unsupported Docker size value: {value!r}")
    number = float(match.group(1))
    unit = match.group(2).lower()
    prefix = unit[:-1]
    if not prefix:
        multiplier = 1
    elif prefix.endswith("i"):
        multiplier = 1024 ** ("kmgt".index(prefix[0]) + 1)
    else:
        multiplier = 1000 ** ("kmgt".index(prefix[0]) + 1)
    return int(number * multiplier)


def run(command: list[str]) -> str:
    completed = subprocess.run(command, check=True, text=True, capture_output=True, timeout=30)
    return completed.stdout.strip()


def cpus_from_nano_cpus(value: int | None) -> float | None:
    if value is None or value <= 0:
        return None
    return value / 1_000_000_000


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def host_memory_bytes() -> int | None:
    try:
        return int(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES"))
    except (AttributeError, OSError, ValueError):
        return None


def compose_prefix(docker: str, project: str, files: list[Path], env_files: list[Path]) -> list[str]:
    command = [docker, "compose", "--project-name", project]
    for env_file in env_files:
        command.extend(("--env-file", str(env_file)))
    for compose_file in files:
        command.extend(("--file", str(compose_file)))
    return command


def collect(docker: str, project: str, files: list[Path], env_files: list[Path]) -> dict:
    prefix = compose_prefix(docker, project, files, env_files)
    container_ids = [value for value in run([*prefix, "ps", "--status", "running", "--quiet"]).splitlines() if value]
    if not container_ids:
        raise RuntimeError(f"No running containers found for Compose project {project!r}")

    inspected = json.loads(run([docker, "inspect", *container_ids]))
    stats_lines = run([docker, "stats", "--no-stream", "--format", "{{json .}}", *container_ids]).splitlines()
    stats_by_id_or_name = {}
    for line in stats_lines:
        if line.strip():
            row = json.loads(line)
            stats_by_id_or_name[row.get("ID", "")] = row
            stats_by_id_or_name[row.get("Name", "")] = row

    containers = []
    for item in inspected:
        labels = item.get("Config", {}).get("Labels") or {}
        service = labels.get("com.docker.compose.service")
        name = str(item.get("Name", "")).lstrip("/")
        raw_stats = stats_by_id_or_name.get(item.get("Id", ""), stats_by_id_or_name.get(name, {}))
        usage_raw = str(raw_stats.get("MemUsage", ""))
        usage_parts = usage_raw.split("/", maxsplit=1)
        try:
            usage_bytes = parse_size_bytes(usage_parts[0]) if usage_parts else None
        except ValueError:
            usage_bytes = None
        try:
            stats_cap_bytes = parse_size_bytes(usage_parts[1]) if len(usage_parts) == 2 else None
        except ValueError:
            stats_cap_bytes = None
        host_config = item.get("HostConfig", {})
        state = item.get("State", {})
        try:
            pids = int(raw_stats.get("PIDs", ""))
        except (TypeError, ValueError):
            pids = None
        containers.append({
            "container": name,
            "service": service,
            "image": item.get("Config", {}).get("Image"),
            "image_id": item.get("Image"),
            "status": state.get("Status"),
            "configured_limits": {
                "memory_bytes": host_config.get("Memory") or None,
                "cpus": cpus_from_nano_cpus(host_config.get("NanoCpus")),
                "nano_cpus": host_config.get("NanoCpus") or None,
            },
            "snapshot": {
                "cpu_percent": raw_stats.get("CPUPerc"),
                "memory_usage_bytes": usage_bytes,
                "memory_usage_display": usage_raw or None,
                "stats_memory_cap_bytes": stats_cap_bytes,
                "memory_percent": raw_stats.get("MemPerc"),
                "pids": pids,
                "network_io": raw_stats.get("NetIO"),
                "block_io": raw_stats.get("BlockIO"),
            },
        })

    missing_memory_limit = sorted(row["service"] or row["container"]
                                  for row in containers if not row["configured_limits"]["memory_bytes"])
    missing_cpu_limit = sorted(row["service"] or row["container"]
                               for row in containers if not row["configured_limits"]["cpus"])
    configured_memory = [row["configured_limits"]["memory_bytes"] for row in containers]
    configured_cpus = [row["configured_limits"]["cpus"] for row in containers]
    total_limit = sum(configured_memory) if configured_memory and all(configured_memory) else None
    total_cpu_limit = sum(configured_cpus) if configured_cpus and all(configured_cpus) else None

    try:
        commit = run(["git", "-C", str(ROOT), "rev-parse", "HEAD"])
        dirty = bool(run(["git", "-C", str(ROOT), "status", "--porcelain"]))
    except subprocess.CalledProcessError:
        commit, dirty = None, None

    return {
        "record_type": "compose_resource_snapshot_not_thesis_result",
        "sampled_at_utc": datetime.now(timezone.utc).isoformat(),
        "compose_project": project,
        "compose_files": [{"path": path.name, "sha256": sha256_file(path)} for path in files],
        "code_commit": commit,
        "working_tree_dirty": dirty,
        "host": {
            "platform": platform.platform(),
            "logical_cpu_count": os.cpu_count(),
            "memory_bytes": host_memory_bytes(),
        },
        "docker_server_version": run([docker, "version", "--format", "{{.Server.Version}}"]),
        "docker_compose_version": run([docker, "compose", "version", "--short"]),
        "container_count": len(containers),
        "containers_without_explicit_memory_limit": missing_memory_limit,
        "containers_without_explicit_cpu_limit": missing_cpu_limit,
        "aggregate_configured_memory_limit_bytes": total_limit,
        "aggregate_configured_cpu_quota": total_cpu_limit,
        "containers": sorted(containers, key=lambda row: (row["service"] or "", row["container"])),
        "interpretation": "A snapshot is not a representative load test and does not establish any proposal threshold.",
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-name", required=True, help="exact Compose project name; this command is read-only")
    parser.add_argument("--compose-file", action="append", type=Path,
                        help="Compose file; repeat to include opt-in overlays (default: deploy/docker-compose.yml)")
    parser.add_argument("--env-file", action="append", type=Path, default=[], help="Compose env file; repeat as needed")
    parser.add_argument("--docker", default="docker")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args(argv)
    files = [path.resolve() for path in (args.compose_file or [ROOT / "deploy/docker-compose.yml"])]
    env_files = [path.resolve() for path in args.env_file]
    for path in [*files, *env_files]:
        if not path.is_file():
            parser.error(f"file not found: {path}")
    try:
        report = collect(args.docker, args.project_name, files, env_files)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        parser.error(str(exc))
    print(f"Wrote read-only Docker resource snapshot to {args.out}; no threshold is evaluated.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
