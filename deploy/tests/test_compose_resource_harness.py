from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import collect_compose_resources as snapshot  # noqa: E402


class ComposeResourceHarnessTest(unittest.TestCase):
    def test_parses_decimal_and_binary_docker_sizes(self) -> None:
        self.assertEqual(snapshot.parse_size_bytes("1B"), 1)
        self.assertEqual(snapshot.parse_size_bytes("1.5MB"), 1_500_000)
        self.assertEqual(snapshot.parse_size_bytes("1.5GiB"), int(1.5 * 1024**3))

    def test_converts_cpu_quota_from_nanocpus(self) -> None:
        self.assertEqual(snapshot.cpus_from_nano_cpus(500_000_000), 0.5)
        self.assertIsNone(snapshot.cpus_from_nano_cpus(None))
        self.assertIsNone(snapshot.cpus_from_nano_cpus(0))

    def test_rejects_unknown_size_units(self) -> None:
        with self.assertRaises(ValueError):
            snapshot.parse_size_bytes("unknown")

    def test_collect_command_uses_only_read_only_compose_subcommands(self) -> None:
        prefix = snapshot.compose_prefix("docker", "isolated-project", [Path("compose.yml")], [])
        self.assertEqual(prefix, ["docker", "compose", "--project-name", "isolated-project",
                                  "--file", "compose.yml"])
        self.assertNotIn("up", prefix)
        self.assertNotIn("down", prefix)


if __name__ == "__main__":
    unittest.main()
