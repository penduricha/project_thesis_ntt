#!/usr/bin/env python3
"""Exercise repo NGINX config with a local fake upstream; no real app/data required.
Run: python3 deploy/tests/test_nginx_proxy.py /path/to/nginx
"""
import hashlib
import base64
import http.client
import http.server
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
NGINX = sys.argv[1] if len(sys.argv) > 1 else 'nginx'

class Upstream(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Upgrade', '').lower() == 'websocket':
            self.send_response(101, 'Switching Protocols')
            self.send_header('Upgrade', 'websocket')
            self.send_header('Connection', 'upgrade')
            self.end_headers()
        else:
            body = json.dumps(dict(self.headers)).encode()
            self.send_response(200)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    def log_message(self, *args):
        pass

with tempfile.TemporaryDirectory(prefix='ntt-nginx-') as temp:
    d = Path(temp)
    for sub in ('conf.d', 'snippets', 'logs', 'html'):
        (d / sub).mkdir()
    (d / 'html/index.html').write_text('test qbank')
    upstream = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Upstream)
    threading.Thread(target=upstream.serve_forever, daemon=True).start()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    for source in (ROOT / 'deploy/nginx/snippets').glob('*.conf'):
        (d / 'snippets' / source.name).write_text(source.read_text())
    source = (ROOT / 'deploy/nginx/conf.d/qbank.conf').read_text()
    source = source.replace('listen 80;', f'listen 127.0.0.1:{port};')
    source = source.replace('/etc/nginx/snippets/', f'{d}/snippets/')
    source = source.replace('/usr/share/nginx/html/qbank', str(d / 'html'))
    source = source.replace('http://be_web_admin:8080', f'http://127.0.0.1:{upstream.server_port}')
    (d / 'conf.d/qbank.conf').write_text(source)
    admin = (ROOT / 'deploy/nginx/conf.d/admin.conf').read_text()
    admin = admin.replace('listen 80;', f'listen 127.0.0.1:{port};')
    admin = admin.replace('/etc/nginx/snippets/', f'{d}/snippets/')
    admin = admin.replace('/usr/share/nginx/html/admin', str(d / 'html'))
    admin = admin.replace('http://be_web_admin:8080', f'http://127.0.0.1:{upstream.server_port}')
    (d / 'conf.d/admin.conf').write_text(admin)
    main = (ROOT / 'deploy/nginx/nginx.conf').read_text()
    main = main.replace('/etc/nginx/conf.d/*.conf', f'{d}/conf.d/*.conf')
    main = main.replace('/var/log/nginx/', f'{d}/logs/')
    # The test binary may have been built without gzip, but production includes it.
    if os.getenv('NGINX_TEST_WITHOUT_GZIP') == '1':
        main = re.sub(r'    gzip on;.*?        font/woff2;', '', main, flags=re.S)
    mime = Path(NGINX).resolve().parent.parent / 'conf/mime.types'
    if not mime.exists():
        mime = Path('/etc/nginx/mime.types')
    main = main.replace('/etc/nginx/mime.types', str(mime))
    (d / 'nginx.conf').write_text(main)
    subprocess.run([NGINX, '-t', '-p', str(d), '-c', str(d / 'nginx.conf')], check=True)
    proc = subprocess.Popen([NGINX, '-p', str(d), '-c', str(d / 'nginx.conf'), '-g', 'daemon off;'])
    try:
        for _ in range(100):
            try:
                with socket.create_connection(('127.0.0.1', port), timeout=.2):
                    break
            except OSError:
                if proc.poll() is not None:
                    raise RuntimeError('nginx exited during startup')
                time.sleep(.03)
        def request(path, headers=None):
            conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
            h = {'Host': f'qbank.local:{port}'}
            h.update(headers or {})
            conn.request('GET', path, headers=h)
            r = conn.getresponse()
            body, status, rh = r.read(), r.status, dict(r.getheaders())
            conn.close()
            return status, rh, body
        status, headers, body = request('/index.html')
        assert status == 200 and body == b'test qbank', (status, body)
        assert headers.get('X-Content-Type-Options') == 'nosniff', headers
        assert 'Content-Security-Policy-Report-Only' in headers, headers
        original = (ROOT / 'qbank-console-vue3/index.html').read_text()
        inline = re.search(r'<script>(.*?)</script>', original, re.S).group(1)
        digest = base64.b64encode(hashlib.sha256(inline.encode()).digest()).decode()
        assert "'sha256-" + digest + "'" in headers['Content-Security-Policy-Report-Only']
        status, headers, body = request('/api/test', {'X-Forwarded-For': '203.0.113.9', 'Forwarded': 'for=203.0.113.9', 'X-Forwarded-Port': '444'})
        forwarded = json.loads(body)
        assert status == 200 and forwarded['X-Forwarded-For'] == '127.0.0.1', forwarded
        assert 'Forwarded' not in forwarded and 'X-Forwarded-Port' not in forwarded, forwarded
        assert forwarded['X-Forwarded-Host'] == f'qbank.local:{port}', forwarded
        status, _, _ = request('/api/mobile/chat/ws?ticket=TEST_SECRET_TICKET', {'Connection': 'Upgrade', 'Upgrade': 'websocket'})
        assert status == 101, status
        status, _, _ = request('/api/mobile/chat/ws?ticket=TEST_SECRET_TICKET', {'Host': f'admin.local:{port}', 'Connection': 'Upgrade', 'Upgrade': 'websocket'})
        assert status == 101, status
        statuses = [request('/api/mobile/admin/auth/login')[0] for _ in range(10)]
        assert 429 in statuses, statuses
        assert request('/api/mobile/admin/auth/login', {'Host': f'admin.local:{port}'})[0] == 429
        time.sleep(.1)
        log = (d / 'logs/access.log').read_text()
        assert 'TEST_SECRET_TICKET' not in log and '203.0.113.9' not in log, log
        print('NGINX proxy: syntax, headers, XFF, WS 101, rate limit, log redaction OK')
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        upstream.shutdown()
