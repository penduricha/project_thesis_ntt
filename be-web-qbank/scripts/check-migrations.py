#!/usr/bin/env python3
"""
Kiểm tra tĩnh chuỗi migration Flyway — KHÔNG cần JDK/MariaDB, chạy được trong CI.

Lý do tồn tại: CI job db-migration (mariadb:11.4 + Flyway API) chứng minh chuỗi CHẠY được
trên database trống, nhưng job đó chỉ bật khi có DB. Script này chặn những lỗi làm hỏng
chuỗi mà đọc code không thấy, và giữ nguyên tắc "một nguồn sự thật":

  1. Tên file đúng chuẩn V<n>__<ten>.sql, version duy nhất và tăng dần.
  2. Không có lệnh của client (DELIMITER / USE / SOURCE / \\!) — Flyway từ chối DELIMITER,
     đó chính là lý do 2 CREATE TRIGGER trong sql/2026-11-19-02 phải viết lại.
  3. Không có câu quyền quản trị (CREATE USER / GRANT / REVOKE / FLUSH / SET GLOBAL /
     DROP DATABASE): những thứ đó nằm ngoài migration, xem sql/ops/grants.sql.
  4. Mọi CREATE TABLE phải có IF NOT EXISTS — migration chạy trên DB đã tồn tại (prod được
     baseline từ version 0) nên câu không idempotent sẽ dựng đứng lúc khởi động.
  5. Cấm DROP TABLE trong migration.
  6. Mỗi bảng có @Table trong Java phải được CREATE đâu đó trong db/migration.
  7. Thứ tự FK: bảng cha phải được tạo trước bảng con (cùng file hoặc file trước).
  8. sql/ không còn chứa CREATE/ALTER TABLE — schema chỉ sống trong db/migration.
  9. FOREIGN KEY không được mang COMMENT — MariaDB chỉ nhận COMMENT cho cột/KI/CHECK,
     gắn vào FK là lỗi 1064 (đã xảy ra 2 lần ở V4__eval_tables.sql).
 10. CHECK không được tham chiếu cột AUTO_INCREMENT của chính bảng — MariaDB reject bằng
     ERROR 1901, nghĩa là CREATE TABLE không chạy nổi (đã xảy ra với ntt_topics).
 12. INSERT trong migration phải có ON DUPLICATE KEY UPDATE / INSERT IGNORE — chiến lược
     "baseline từ version 0, áp lại toàn bộ chuỗi lên DB đã có" chỉ an toàn khi mọi câu vô hại
     khi chạy lần hai.
 11. Mọi '--' phải là comment hợp lệ của server: theo sau là khoảng trắng hoặc hết dòng.
     `--comment` (không có dấu cách) KHÔNG phải comment ở MariaDB -> lỗi 1064 lúc migrate.
     Đây là lỗi thật đã xảy ra với V1 (ngày 2026-12-07, CI job db-migration bắt được).

Dùng: python3 be-web-qbank/scripts/check-migrations.py      (exit 1 nếu có lỗi)
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]          # be-web-qbank/
MIGRATION_DIR = ROOT / "src" / "main" / "resources" / "db" / "migration"
SQL_DIR = ROOT / "sql"
JAVA_SRC = ROOT / "src" / "main" / "java"

CLIENT_COMMANDS = re.compile(r"^(DELIMITER|USE|SOURCE|\b\\!)\b", re.I)
ADMIN_COMMANDS = re.compile(
    r"^(CREATE\s+USER|DROP\s+USER|RENAME\s+USER|GRANT|REVOKE|FLUSH|SET\s+GLOBAL|DROP\s+(DATABASE|SCHEMA))\b",
    re.I)
NAME_RE = re.compile(r"^V(\d+)__([a-z0-9][a-z0-9_]*)\.sql$")
BEGIN_END_RE = re.compile(r"(?i)\b(BEGIN|END)\b")
BLOCK_END_RE = re.compile(r"(?i)\s*(IF|LOOP|CASE|WHILE)\b")


def strip_comments(text: str) -> str:
    """Bỏ comment theo ĐÚNG luật MariaDB: '--' chỉ mở comment khi theo sau là khoảng trắng
    hoặc hết dòng. Checker phải nhìn giống server, nếu không nó sẽ tha cho lỗi 1064."""
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    lines = []
    for line in text.splitlines():
        out, quote, i = [], False, 0
        while i < len(line):
            ch = line[i]
            if quote:
                if ch == "'":
                    quote = False
                out.append(ch)
            elif ch == "'":
                quote = True
                out.append(ch)
            elif ch == "-" and line[i:i + 2] == "--" and (
                    i + 2 == len(line) or line[i + 2] in " \t"):
                break
            else:
                out.append(ch)
            i += 1
        lines.append("".join(out))
    return "\n".join(lines)


def split_statements(text: str) -> list[str]:
    """Tách theo ';' nhưng tôn trọng chuỗi đơn và thân BEGIN..END của trigger/procedure.

    Đây chính là cách Flyway tách câu lệnh cho MySQL/MariaDB: bên trong BEGIN..END thì ';'
    không kết thúc câu. Không hiểu BEGIN..END thì một CREATE TRIGGER bị cắt đôi và mọi kiểm
    tra phía trên mất nghĩa.
    """
    statements, buf, quote, depth, i = [], [], False, 0, 0
    while i < len(text):
        ch = text[i]
        if ch == "'":
            quote = not quote
            buf.append(ch)
            i += 1
            continue
        if not quote:
            # PHẢI dùng pattern.match(text, i) chứ không re.match(..., text[i:]): cắt chuỗi
            # làm mất ký tự trước đó nên \\b luôn đúng -> "span_end" bị nhận ra là END.
            word = BEGIN_END_RE.match(text, i)
            if word:
                token = word.group(1).upper()
                if token == "BEGIN":
                    depth += 1
                else:
                    # END IF / END LOOP / END CASE đóng một khối con, KHÔNG đóng BEGIN..END
                    # của trigger. Nếu trừ ở đây thì ';' sau "END IF;" cắt đôi CREATE TRIGGER.
                    if not BLOCK_END_RE.match(text, i + 3):
                        depth = max(0, depth - 1)
                buf.append(text[i:i + len(token)])
                i += len(token)
                continue
            if ch == ";" and depth <= 0:
                statements.append("".join(buf))
                buf = []
                i += 1
                continue
        buf.append(ch)
        i += 1
    if "".join(buf).strip():
        statements.append("".join(buf))
    return [s.strip() for s in statements if s.strip()]


def split_clauses(body: str) -> list[str]:
    """Tách phần thân CREATE TABLE theo dấu phẩy CẤP NGOÀI CÙNG (tôn trọng ngoặc lồng)."""
    out, buf, depth, quote = [], [], 0, False
    for ch in body:
        if ch == "'":
            quote = not quote
            buf.append(ch)
        elif quote:
            buf.append(ch)
        elif ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth -= 1
            buf.append(ch)
        elif ch == "," and depth == 0:
            out.append("".join(buf))
            buf = []
        else:
            buf.append(ch)
    if "".join(buf).strip():
        out.append("".join(buf))
    return [c.strip() for c in out if c.strip()]


def table_body(statement: str) -> str:
    """Nội dung giữa cặp ngoặc đơn của CREATE TABLE (tìm ngoặc đóng ĐỐI XỨNG, không đoán)."""
    start = statement.find("(")
    if start < 0:
        return ""
    depth = 0
    for i in range(start, len(statement)):
        if statement[i] == "(":
            depth += 1
        elif statement[i] == ")":
            depth -= 1
            if depth == 0:
                return statement[start + 1:i]
    return ""


def fk_comment_clauses(statement: str) -> list[str]:
    """Điều khoản FOREIGN KEY có COMMENT -> MariaDB 1064."""
    hits = []
    for clause in split_clauses(table_body(statement)):
        flat = " ".join(clause.split())
        if re.match(r"(?i)CONSTRAINT\s+\w+\s+FOREIGN\s+KEY\b", flat) \
                and re.search(r"(?i)\bCOMMENT\b", flat):
            hits.append(flat.split("(", 1)[0].strip()[:60])
    return hits


def ai_check_conflicts(statement: str) -> list[str]:
    """CHECK tham chiếu cột AUTO_INCREMENT của chính bảng -> MariaDB reject (ERROR 1901).

    Đây là lỗi thật của 2026-11-19-02-business-tables.sql: chk_topic_no_self_parent so
    parent_id <> topic_id khiến V3 không tạo được ntt_topics trên MariaDB 11.4. Đọc DDL
    bằng mắt không thấy được, phải kiểm tự động.
    """
    auto_inc = set(re.findall(r"(?im)^\s*`?(\w+)`?\s+\w+[^,\n]*AUTO_INCREMENT", statement))
    if not auto_inc:
        return []
    hits = []
    # Kết thúc một ràng buộc CHECK = dấu phẩy hoặc xuống dòng (không dùng "head": câu lệnh đã
    # bị ép thành một dòng thì không còn ^ đầu dòng để nhận diện cột AUTO_INCREMENT).
    for match in re.finditer(r"(?i)CONSTRAINT\s+(\w+)\s+CHECK\s*\((.*?)\)\s*(?:,|\n)",
                             statement, re.S):
        used = set(re.findall(r"`?(\w+)`?", match.group(2)))
        overlap = used & auto_inc
        if overlap:
            hits.append(f"{match.group(1)} tham chiếu cột AUTO_INCREMENT {sorted(overlap)}")
    return hits


def bad_comment_lines(raw: str) -> list[int]:
    """Số dòng có '--' không phải comment hợp lệ (server cần khoảng trắng sau '--')."""
    bad = []
    for number, line in enumerate(raw.splitlines(), start=1):
        i, quote = 0, False
        while i < len(line):
            ch = line[i]
            if ch == "'":
                quote = not quote
            elif not quote and line[i:i + 2] == "--":
                # '--' hợp lệ -> cả phần còn lại của dòng là comment, KHÔNG quét tiếp.
                # (Nếu quét tiếp thì dòng phân cách "-- ----- -----" bị báo nhầm.)
                if i + 2 < len(line) and line[i + 2] not in " \t":
                    bad.append(number)
                break
            i += 1
    return bad


def table_name(statement: str) -> str | None:
    match = re.match(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?(\w+)`?", statement, re.I)
    return match.group(1) if match else None


def entity_tables() -> dict[str, str]:
    found: dict[str, str] = {}
    for java in JAVA_SRC.rglob("*.java"):
        match = re.search(r'@Table\s*\(\s*(?:\s*name\s*=\s*)?"(ntt_\w+)"', java.read_text(encoding="utf-8"))
        if match:
            found[match.group(1)] = str(java.relative_to(ROOT))
    return found


def main() -> int:
    if not MIGRATION_DIR.is_dir():
        print(f"LỖI: không thấy {MIGRATION_DIR}")
        return 1

    errors: list[str] = []
    warnings: list[str] = []
    files = sorted(MIGRATION_DIR.glob("*.sql"), key=lambda p: int(NAME_RE.match(p.name).group(1))
                   if NAME_RE.match(p.name) else -1)
    if not files:
        errors.append("db/migration rỗng")

    created: dict[str, int] = {}      # bảng -> index file tạo ra nó
    last_version = 0
    for position, path in enumerate(files):
        match = NAME_RE.match(path.name)
        if not match:
            errors.append(f"{path.name}: sai chuẩn tên file (mong V<n>__<ten>.sql)")
            continue
        version = int(match.group(1))
        if version <= last_version:
            errors.append(f"{path.name}: version {version} không tăng dần (sau {last_version})")
        last_version = version
        raw = path.read_text(encoding="utf-8")
        for line_number in bad_comment_lines(raw):
            errors.append(f"{path.name}:{line_number}: '--' không phải comment hợp lệ "
                          f"(MariaDB cần khoảng trắng sau '--') -> lỗi 1064 lúc migrate")
        for statement in split_statements(strip_comments(raw)):
            head = " ".join(statement.split())
            if CLIENT_COMMANDS.match(head):
                errors.append(f"{path.name}: lệnh client không dùng được với Flyway -> "
                              f"'{head[:70]}'")
            if ADMIN_COMMANDS.match(head):
                errors.append(f"{path.name}: câu quyền quản trị không thuộc migration -> "
                              f"'{head[:70]}' (để trong sql/ops/)")
            if re.match(r"^INSERT\b", head, re.I) and not re.search(
                    r"(?i)ON\s+DUPLICATE\s+KEY\s+UPDATE|INSERT\s+IGNORE", head):
                errors.append(f"{path.name}: INSERT không idempotent -> '{head[:70]}' "
                              f"(cần ON DUPLICATE KEY UPDATE hoặc INSERT IGNORE)")
            if re.match(r"^DROP\s+TABLE\b", head, re.I):
                errors.append(f"{path.name}: cấm DROP TABLE trong migration -> '{head[:70]}'")
            name = table_name(head)
            if name:
                if not re.match(r"^CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\b", head, re.I):
                    errors.append(f"{path.name}: CREATE TABLE {name} thiếu IF NOT EXISTS")
                for bad in fk_comment_clauses(statement):
                    errors.append(f"{path.name}: {name}: FOREIGN KEY mang COMMENT '{bad}' "
                                  f"-> MariaDB 1064. Chuyển ghi chú thành dòng comment '--'.")
                for conflict in ai_check_conflicts(statement):
                    errors.append(f"{path.name}: {name}: MariaDB ERROR 1901 — CHECK {conflict}. "
                                  f"Đổi ràng buộc sang BEFORE UPDATE trigger.")
                if name in created:
                    errors.append(f"{name}: được CREATE ở 2 nơi "
                                  f"({files[created[name]].name} và {path.name})")
                created[name] = position
            alter = re.match(r"^ALTER\s+TABLE\s+`?(\w+)`?", head, re.I)
            if alter and alter.group(1) not in created:
                errors.append(f"{path.name}: ALTER TABLE {alter.group(1)} trước khi bảng được tạo")
            for parent in re.findall(r"REFERENCES\s+`?(\w+)`?", head, re.I):
                if parent not in created and parent != name:
                    errors.append(f"{path.name}: FK tới {parent} nhưng {parent} chưa được tạo "
                                  f"ở file này hoặc file trước (thứ tự migration sai)")
            if re.search(r"\bDELIMITER\b", head, re.I):
                errors.append(f"{path.name}: còn chữ DELIMITER trong câu -> '{head[:70]}'")

    # 6) phủ entity
    for table, java in sorted(entity_tables().items()):
        if table not in created:
            errors.append(f"{java}: @Table(name = \"{table}\") nhưng không có CREATE TABLE "
                          f"trong db/migration")

    # 8) một nguồn sự thật
    if SQL_DIR.is_dir():
        for path in sorted(SQL_DIR.rglob("*.sql")):
            text = strip_comments(path.read_text(encoding="utf-8"))
            for statement in split_statements(text):
                head = " ".join(statement.split())
                if re.match(r"^(CREATE|ALTER)\s+TABLE\b", head, re.I):
                    errors.append(f"sql/{path.relative_to(SQL_DIR)}: còn DDL bảng. Schema chỉ "
                                  f"sống trong src/main/resources/db/migration (dup = drift).")
                    break

    print(f"Migration: {len(files)} file | bảng được tạo: {len(created)}")
    for warning in warnings:
        print("  ! " + warning)
    if errors:
        print(f"\n{len(errors)} LỖI:")
        for error in errors:
            print("  - " + error)
        return 1
    print("OK: chuỗi migration đúng chuẩn, idempotent, không có lệnh client/quyền, "
          "phủ đủ bảng entity, sql/ không còn DDL.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
