#!/usr/bin/env python3
"""Check bounded runtime resources for every service in the development Compose stack."""
from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
COMPOSE = ROOT / "deploy/docker-compose.yml"
OVERLAYS = (
    ROOT / "deploy/docker-compose.dev.yml",
    ROOT / "deploy/docker-compose.debug.yml",
    ROOT / "deploy/docker-compose.ai-egress.yml",
    ROOT / "deploy/docker-compose.thesis-eval-fewshot.yml",
)
# User-facing budget is decimal GB; 26 GB = 26,000,000,000 bytes.
MEMORY_BUDGET_BYTES = 26_000_000_000

# Memory values in Compose are intentionally fixed ceilings, not operator-provided
# environment variables that could silently make the aggregate exceed the budget.
EXPECTED_LIMITS = {
    "nginx": (256 * 1024**2, 0.5),
    "mariadb": (4 * 1024**3, 2.0),
    "redis": (512 * 1024**2, 0.5),
    "ai_redis": (512 * 1024**2, 0.5),
    "be_web_admin": (2560 * 1024**2, 1.5),
    "ai_worker": (3 * 1024**3, 2.0),
    "moodle_php": (2 * 1024**3, 1.5),
    "moodle_cron": (768 * 1024**2, 0.5),
}

_SIZE_RE = re.compile(r"^(\d+(?:\.\d+)?)\s*([kmgt])(?:i?b)?$", re.IGNORECASE)
_SIZE_MULTIPLIER = {"k": 1024, "m": 1024**2, "g": 1024**3, "t": 1024**4}


def parse_compose_memory(value: object) -> int:
    if isinstance(value, bool):
        raise ValueError("boolean is not a memory limit")
    if isinstance(value, int):
        return value
    text = str(value).strip()
    if text.isdecimal():
        return int(text)
    match = _SIZE_RE.fullmatch(text)
    if not match:
        raise ValueError(f"unsupported Compose memory limit: {value!r}")
    amount = float(match.group(1))
    unit = match.group(2).lower()
    return int(amount * _SIZE_MULTIPLIER[unit])


def validate_services(services: dict) -> tuple[int, float]:
    names = set(services)
    if names != set(EXPECTED_LIMITS):
        raise AssertionError(f"Compose service set changed: {sorted(names)}")
    total_memory = 0
    total_cpus = 0.0
    for name, (expected_memory, expected_cpus) in EXPECTED_LIMITS.items():
        service = services[name]
        if "mem_limit" not in service or "cpus" not in service:
            raise AssertionError(f"{name} must declare both mem_limit and cpus")
        memory = parse_compose_memory(service["mem_limit"])
        cpus = float(service["cpus"])
        if memory != expected_memory or not math.isclose(cpus, expected_cpus, rel_tol=0, abs_tol=1e-9):
            raise AssertionError(
                f"{name}: expected ({expected_memory} bytes, {expected_cpus} CPUs), "
                f"got ({memory} bytes, {cpus} CPUs)"
            )
        total_memory += memory
        total_cpus += cpus
    if total_memory >= MEMORY_BUDGET_BYTES:
        raise AssertionError(f"aggregate memory cap {total_memory} must remain below 26 GB")
    return total_memory, total_cpus


class ComposeResourceLimitsTest(unittest.TestCase):
    def test_compose_memory_parser_accepts_yaml_and_normalized_json_units(self) -> None:
        for value, expected in (("4g", 4 * 1024**3), ("2560m", 2560 * 1024**2), (str(256 * 1024**2), 256 * 1024**2)):
            with self.subTest(value=value):
                self.assertEqual(parse_compose_memory(value), expected)
        with self.assertRaises(ValueError):
            parse_compose_memory("256 elephants")

    def test_all_base_services_have_explicit_caps_under_ram_budget(self) -> None:
        compose = yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))
        total_memory, total_cpus = validate_services(compose["services"])
        self.assertEqual(total_memory, 13.5 * 1024**3)
        self.assertEqual(total_cpus, 9.0)

    def test_nginx_worker_count_is_bounded_for_the_cpu_capped_service(self) -> None:
        nginx = (ROOT / "deploy/nginx/nginx.conf").read_text(encoding="utf-8")
        self.assertRegex(nginx, r"(?m)^worker_processes\s+1\s*;")
        self.assertNotRegex(nginx, r"(?m)^worker_processes\s+auto\s*;")

    def test_redis_maxmemory_leaves_cgroup_overhead_and_preserves_data_on_pressure(self) -> None:
        services = yaml.safe_load(COMPOSE.read_text(encoding="utf-8"))["services"]
        for name in ("redis", "ai_redis"):
            command = services[name]["command"]
            with self.subTest(service=name):
                self.assertIn("--maxmemory 384mb", command)
                self.assertIn("--maxmemory-policy noeviction", command)
                self.assertLess(parse_compose_memory("384mb"), EXPECTED_LIMITS[name][0])

    def test_overlays_do_not_remove_or_raise_base_caps(self) -> None:
        for overlay in OVERLAYS:
            compose = yaml.safe_load(overlay.read_text(encoding="utf-8"))
            for service_name, service in (compose.get("services") or {}).items():
                with self.subTest(overlay=overlay.name, service=service_name):
                    self.assertIn(service_name, EXPECTED_LIMITS, "overlay must not add an uncapped service")
                    self.assertNotIn("mem_limit", service)
                    self.assertNotIn("cpus", service)
                    self.assertNotIn("deploy", service)

    @unittest.skipUnless(shutil.which("docker"), "Docker Compose CLI is not installed")
    def test_docker_compose_config_accepts_caps_without_starting_services(self) -> None:
        required = {
            "MARIADB_ROOT_PASSWORD": "test-only-root",
            "BE_MARIADB_USERNAME": "test-backend",
            "BE_MARIADB_PASSWORD": "test-only-backend",
            "AI_MARIADB_USERNAME": "test-ai",
            "AI_MARIADB_PASSWORD": "test-only-ai",
            "MOODLE_DB_USER": "test-moodle",
            "MOODLE_DB_PASS": "test-only-moodle",
            "REDIS_PASSWORD": "test-only-redis",
            "AI_REDIS_PASSWORD": "test-only-ai-redis",
            "JWT_SECRET": "test-only-jwt",
            "TOTP_MASTER_KEY_V2": "test-only-totp",
            "AI_INTERNAL_TOKEN": "test-only-internal",
            "AI_LLM_FEW_SHOT_HOST_FILE": "/tmp/test-only-few-shot.json",
        }
        with tempfile.TemporaryDirectory() as temporary:
            env_file = Path(temporary) / "compose-test.env"
            env_file.write_text("".join(f"{key}={value}\n" for key, value in required.items()), encoding="utf-8")
            for overlay in (None, *OVERLAYS):
                with self.subTest(overlay=overlay.name if overlay else "base"):
                    command = [
                        "docker", "compose", "--project-name", "resource-policy-test",
                        "--env-file", str(env_file), "--file", str(COMPOSE),
                    ]
                    if overlay:
                        command.extend(("--file", str(overlay)))
                    command.extend(("config", "--format", "json"))
                    result = subprocess.run(command, cwd=ROOT, check=True, text=True, capture_output=True, timeout=60)
                    parsed = json.loads(result.stdout)
                    total_memory, total_cpus = validate_services(parsed["services"])
                    self.assertEqual(total_memory, 13.5 * 1024**3)
                    self.assertEqual(total_cpus, 9.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
