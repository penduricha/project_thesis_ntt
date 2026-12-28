#!/usr/bin/env python3
"""Keep the REST chat body cap consistent on every checked-in QBank/admin edge."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
CONFIGS = (
    ROOT / "deploy/nginx/conf.d/qbank.conf",
    ROOT / "deploy/nginx/conf.d/admin.conf",
    ROOT / "deploy/nginx/production/qbank.conf.example",
)
WS_ROUTES = (
    "/api/mobile/chat/ws",
    "/api/web/admin/2fa/events/ws",
    "/api/web/system/availability/ws",
)

for config_path in CONFIGS:
    text = config_path.read_text()
    match = re.search(r"^\s*location\s+\^~\s+/api/mobile/chat/\s*\{(.*?)^\s*\}", text, re.S | re.M)
    assert match, f"missing bounded chat location in {config_path}"
    block = match.group(1)
    assert re.search(r"client_max_body_size\s+64k\s*;", block), config_path
    assert re.search(r"limit_req\s+zone=api_zone\s+burst=60\s+nodelay\s*;", block), config_path
    assert re.search(r"proxy_pass\s+http://be_web_admin:8080\s*;", block), config_path
    general_api = re.search(r"^\s*location\s+/api/\s*\{", text, re.M)
    assert general_api, f"missing general API location in {config_path}"
    assert match.start() < general_api.start(), config_path

    for route in WS_ROUTES:
        if route not in text:
            continue
        ws = re.search(
            rf"^\s*location\s*=\s*{re.escape(route)}\s*\{{(.*?)^\s*\}}",
            text,
            re.S | re.M,
        )
        assert ws, f"missing exact WebSocket location for {route} in {config_path}"
        assert re.search(r"client_max_body_size\s+1k\s*;", ws.group(1)), (config_path, route)

print("QBank/admin chat REST and WebSocket body caps and API rate limits are configured consistently")
