#!/usr/bin/env python3
"""Narrow regression check for JWT-shaped literals in tracked custom source.

Reports paths and line numbers only. Does not validate tokens, scan Git history,
large/binary files or replace a complete secret scanner. Supply paths to test
fixtures without requiring Git. Never print matched token values.
"""
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCOPES = ("be-web-admin/", "be-server-ai/", "server-ai-worker/", "qbank-console-vue3/",
          "fe_web_admin/", "app_mobile/", "python_demo_llm/", "deploy/")
JWT = re.compile(rb"\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{10,}\b")


def check(path):
    try:
        if not path.is_file() or path.stat().st_size > 3_000_000:
            return []
        data = path.read_bytes()
        if b"\0" in data:
            return []
        return [data.count(b"\n", 0, m.start()) + 1 for m in JWT.finditer(data)]
    except OSError as error:
        print(f"Cannot read {path}: {error.__class__.__name__}", file=sys.stderr)
        raise


def main():
    if len(sys.argv) > 1:
        paths = [pathlib.Path(arg) for arg in sys.argv[1:]]
    else:
        names = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).split(b"\0")
        paths = [ROOT / name.decode("utf-8", "surrogateescape") for name in names if name
                 and name.decode("utf-8", "surrogateescape").startswith(SCOPES)]
    findings = 0
    for path in paths:
        for line in check(path):
            print(f"JWT-shaped literal: {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path.name}:{line}", file=sys.stderr)
            findings += 1
    if findings:
        print(f"{findings} candidate(s); triage privately, never paste values. Check Git history separately.", file=sys.stderr)
        return 1
    print("No JWT-shaped literals in selected files; narrow scan only, not proof of no secrets.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
