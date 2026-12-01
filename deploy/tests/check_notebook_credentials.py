#!/usr/bin/env python3
"""Catch literal bearer tokens in notebook cells and outputs without printing values.

This is a narrow regression check, not a substitute for an organization-wide secret scanner.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
assignment = re.compile(r"(?im)^\s*(?:TOKEN|WORKER_TOKEN)\s*=\s*['\"]([^'\"]+)['\"]")
# Ignore explicit placeholders only; the check deliberately does not print matched values.
placeholders = {"token", "placeholder", "changeme", "your_token", "paste_token_here"}
failures = []
for path in sorted((ROOT / "python_demo_llm").glob("*.ipynb")):
    try:
        notebook = json.loads(path.read_text(encoding="utf-8"))
        for number, cell in enumerate(notebook.get("cells", []), 1):
            source = "".join(cell.get("source", []))
            output = json.dumps(cell.get("outputs", []), ensure_ascii=False)
            for text in (source, output):
                if any(m.group(1).lower() not in placeholders for m in assignment.finditer(text)):
                    failures.append(f"{path.relative_to(ROOT)}: cell {number}")
    except (OSError, json.JSONDecodeError) as error:
        failures.append(f"{path.relative_to(ROOT)}: unreadable notebook ({type(error).__name__})")
if failures:
    print("Literal notebook credential or invalid notebook detected:", *failures, sep="\n", file=sys.stderr)
    sys.exit(1)
print("Notebook literal token check passed (not a full secret scan).")
