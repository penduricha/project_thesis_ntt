#!/usr/bin/env python3
"""In "What went wrong" của Gradle thành annotation khi job đỏ.

Lý do tồn tại: log thô của GitHub Actions nằm trên blob storage mà môi trường phát triển
không tải được (chỉ github.com/api.github.com đi được). Khi `gradlew test` fail mà chưa kịp
sinh JUnit XML (lỗi compile, lỗi plugin, "No tests found for given includes"...), script
annotate_junit_failures.py chỉ có thể báo "inspect runner log" — tức là mù. Script này đọc
file log Gradle mà step đã capture lại và đẩy đúng vùng chẩn đoán lên annotation.

Dùng: python3 deploy/tests/gradle_failure_annotations.py <duong-dan-log> [max_lines]
"""
from pathlib import Path
import re
import sys


def esc(text: str) -> str:
    """Escape cho workflow command ::error::."""
    return text.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')


def main() -> int:
    if len(sys.argv) < 2:
        print('usage: gradle_failure_annotations.py <log> [max_lines]', file=sys.stderr)
        return 2
    log = Path(sys.argv[1])
    limit = int(sys.argv[2]) if len(sys.argv) > 2 else 40
    if not log.exists():
        print(f'::error::không thấy log Gradle {log}')
        return 0
    lines = log.read_text(errors='replace').splitlines()

    # 1) Vùng "What went wrong:" -> "Try:" (Gradle in ra khi task fail).
    start = next((i for i, l in enumerate(lines) if 'What went wrong' in l), None)
    emitted = 0
    if start is not None:
        block = []
        for line in lines[start:start + limit]:
            if line.strip().startswith('Try:') or re.match(r'^\s*BUILD (FAILED|SUCCESSFUL)', line):
                break
            block.append(line.rstrip())
        body = '\n'.join(block)[:3500]
        print(f'::error::{esc(body)}')
        emitted += len(block)

    # 2) Những dòng nguyên nhân thật, kể cả khi Gradle không in khối trên.
    pattern = re.compile(
        r'(FAILED|Execution failed|No tests found|Could not resolve|Cannot resolve'
        r'|Compilation error|error:|Caused by:|SQLException|SQLSyntaxErrorException'
        r'|SQLState|ERR-CODE|Unsupported Database|FlywayException'
        r'|Communications link|Connection refused|Unknown database|Access denied)')
    hits = [l.strip()[:400] for l in lines if pattern.search(l)]
    # Bỏ dòng trùng với khối đã in, giữ 12 dòng cuối (thường là nguyên nhân gần nhất).
    seen = set()
    for h in hits[-12:]:
        if h not in seen:
            seen.add(h)
            print(f'::error::{esc(h)}')
            emitted += 1

    if emitted == 0:
        for line in lines[-15:]:
            print(f'::error::{esc(line.rstrip()[:400])}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
