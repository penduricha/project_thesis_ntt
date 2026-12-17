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
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
NGINX = sys.argv[1] if len(sys.argv) > 1 else 'nginx'

# Keep both the local edge and the separately maintained production example in
# sync with the browser-facing WebSocket endpoints.
WS_ROUTES = (
    '/api/web/admin/2fa/events/ws',
    '/api/web/system/availability/ws',
)
for config_path in (
    ROOT / 'deploy/nginx/conf.d/qbank.conf',
    ROOT / 'deploy/nginx/production/qbank.conf.example',
):
    config_text = config_path.read_text()
    for route in WS_ROUTES:
        match = re.search(rf'location = {re.escape(route)}\s*\{{(.*?)\n\s*\}}', config_text, re.S)
        assert match, (config_path, route)
        block = match.group(1)
        assert re.search(r'proxy_set_header\s+Upgrade\s+\$http_upgrade;', block), (config_path, route)
        assert re.search(r'proxy_set_header\s+Connection\s+"upgrade";', block), (config_path, route)
        assert re.search(r'proxy_read_timeout\s+3600s;', block), (config_path, route)
        assert re.search(r'proxy_send_timeout\s+3600s;', block), (config_path, route)
        assert re.search(r'proxy_buffering\s+off;', block), (config_path, route)

UPSTREAM_WS_REQUESTS = []

class Upstream(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get('Upgrade', '').lower() == 'websocket':
            UPSTREAM_WS_REQUESTS.append((self.path, dict(self.headers)))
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

class FakeFastCGI(socketserver.BaseRequestHandler):
    """Minimal FastCGI responder that returns parameters for proxy-header tests."""
    def handle(self):
        def read_exact(length):
            data = b''
            while len(data) < length:
                part = self.request.recv(length - len(data))
                if not part:
                    raise EOFError()
                data += part
            return data
        def length_at(data, offset):
            first = data[offset]
            if first & 0x80:
                return struct.unpack('!I', data[offset:offset + 4])[0] & 0x7fffffff, offset + 4
            return first, offset + 1
        params = bytearray()
        request_id = 1
        while True:
            header = read_exact(8)
            version, kind, request_id, length, padding, _ = struct.unpack('!BBHHBB', header)
            content = read_exact(length)
            read_exact(padding)
            if version != 1:
                raise ValueError('unexpected FastCGI version')
            if kind == 4:
                params.extend(content)
            if kind == 5 and length == 0:
                break
        values, offset = {}, 0
        while offset < len(params):
            n, offset = length_at(params, offset)
            v, offset = length_at(params, offset)
            name = bytes(params[offset:offset + n]).decode()
            offset += n
            values[name] = bytes(params[offset:offset + v]).decode()
            offset += v
        body = json.dumps(values).encode()
        data = b'Status: 200 OK\r\nContent-Type: application/json\r\nContent-Length: ' + str(len(body)).encode() + b'\r\n\r\n' + body
        def record(kind, payload):
            return struct.pack('!BBHHBB', 1, kind, request_id, len(payload), 0, 0) + payload
        self.request.sendall(record(6, data) + record(6, b'') + record(3, b'\0' * 8))

with tempfile.TemporaryDirectory(prefix='ntt-nginx-') as temp:
    d = Path(temp)
    for sub in ('conf.d', 'snippets', 'logs', 'html'):
        (d / sub).mkdir()
    (d / 'html/index.html').write_text('test qbank')
    (d / 'html/index.php').write_text('<?php // fake file; no PHP is executed')
    (d / 'html/pluginfile.php').write_text('<?php // fake file; no PHP is executed')
    # Dummy sensitive-looking files exercise regex location precedence.
    (d / 'html/.env.png').write_text('SHOULD_NOT_BE_SERVED')
    (d / 'html/Gruntfile.js').write_text('SHOULD_NOT_BE_SERVED')
    (d / 'html/local/test/cli').mkdir(parents=True)
    (d / 'html/local/test/cli/private.js').write_text('SHOULD_NOT_BE_SERVED')
    (d / 'html/safe.js').write_text('safe')
    fastcgi = socketserver.ThreadingTCPServer(('127.0.0.1', 0), FakeFastCGI)
    threading.Thread(target=fastcgi.serve_forever, daemon=True).start()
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
    moodle = (ROOT / 'deploy/nginx/conf.d/moodle.conf').read_text()
    moodle = moodle.replace('listen 80;', f'listen 127.0.0.1:{port};')
    moodle = moodle.replace('/var/www/moodle/public', str(d / 'html'))
    moodle = moodle.replace('moodle_php:9000', f'127.0.0.1:{fastcgi.server_address[1]}')
    moodle = moodle.replace('/var/log/nginx/', f'{d}/logs/')
    fastcgi_params = Path(NGINX).resolve().parent.parent / 'conf/fastcgi_params'
    if not fastcgi_params.exists():
        fastcgi_params = Path('/etc/nginx/fastcgi_params')
    moodle = moodle.replace('include fastcgi_params;', f'include {fastcgi_params};')
    (d / 'conf.d/moodle.conf').write_text(moodle)
    main = (ROOT / 'deploy/nginx/nginx.conf').read_text()
    # Use only temporary paths, including when testing an OS-packaged nginx as
    # an unprivileged user (whose defaults may point at /run and /var/lib).
    main = f'pid {d}/nginx.pid;\n' + main
    main = main.replace('http {', f'http {{\n    client_body_temp_path {d}/client_temp;\n    proxy_temp_path {d}/proxy_temp;\n    fastcgi_temp_path {d}/fastcgi_temp;\n    uwsgi_temp_path {d}/uwsgi_temp;\n    scgi_temp_path {d}/scgi_temp;', 1)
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
        # NGINX must reject an oversized import before forwarding its body to Spring.
        for host in ('qbank.local', 'admin.local'):
            conn = http.client.HTTPConnection('127.0.0.1', port, timeout=5)
            conn.putrequest('POST', '/api/web/admin/questions/import', skip_host=True)
            conn.putheader('Host', f'{host}:{port}')
            conn.putheader('Content-Length', str(16 * 1024 * 1024 + 1))
            conn.putheader('Expect', '100-continue')
            conn.endheaders()
            result = conn.getresponse()
            assert result.status == 413, (host, result.status)
            result.read()
            conn.close()
        # Chunked transfer must not bypass the import cap either. NGINX buffers the
        # body by default; the fake upstream must never be handed this request.
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=20)
        chunk = b'x' * (1024 * 1024)
        conn.request('POST', '/api/web/admin/questions/import',
                     body=iter([chunk] * 17),
                     headers={'Host': f'qbank.local:{port}', 'Transfer-Encoding': 'chunked'},
                     encode_chunked=True)
        result = conn.getresponse()
        assert result.status == 413, result.status
        result.read()
        conn.close()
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
        status, _, body = request('/index.php', {'Host': f'moodle.local:{port}',
            'X-Forwarded-For': '203.0.113.9', 'Forwarded': 'for=203.0.113.9',
            'X-Forwarded-Port': '444', 'X-Forwarded-Prefix': '/evil', 'Proxy': 'http://evil.invalid'})
        forwarded = json.loads(body)
        assert status == 200 and forwarded['HTTP_X_FORWARDED_FOR'] == '127.0.0.1', forwarded
        assert forwarded['SERVER_PORT'] == str(port), forwarded
        # Published host port can differ from NGINX's container/listener port.
        status, _, body = request('/index.php', {'Host': 'moodle.local:8001'})
        assert status == 200 and json.loads(body)['SERVER_PORT'] == '8001', body
        status, _, body = request('/index.php', {'Host': 'moodle.local'})
        assert status == 200 and json.loads(body)['SERVER_PORT'] == str(port), body
        for key in ('HTTP_FORWARDED', 'HTTP_X_FORWARDED_PORT', 'HTTP_X_FORWARDED_PREFIX', 'HTTP_PROXY'):
            assert not forwarded.get(key), (key, forwarded)
        # Moodle slasharguments, including an asset extension, must execute the
        # PHP script, not be swallowed by the static-file regex.
        status, _, body = request('/pluginfile.php/123/mod_resource/content/1/file.jpg',
                                  {'Host': f'moodle.local:{port}'})
        params = json.loads(body)
        assert status == 200 and params['SCRIPT_FILENAME'] == str(d / 'html/pluginfile.php'), params
        assert params['PATH_INFO'] == '/123/mod_resource/content/1/file.jpg', params
        status, _, _ = request('/missing.php/123/file.jpg', {'Host': f'moodle.local:{port}'})
        assert status == 404, status
        for path in ('/.env.png', '/Gruntfile.js', '/config.php/file.jpg', '/local/test/cli/private.js'):
            status, _, body = request(path, {'Host': f'moodle.local:{port}'})
            assert status == 404 and b'SHOULD_NOT_BE_SERVED' not in body, (path, status, body)
        status, _, body = request('/safe.js', {'Host': f'moodle.local:{port}'})
        assert status == 200 and body == b'safe', (status, body)
        status, _, body = request('/.env.png')
        assert status == 404 and b'SHOULD_NOT_BE_SERVED' not in body, (status, body)
        for host in (f'qbank.local:{port}', f'admin.local:{port}'):
            for act_path in ('/api/actuator/health', '/api/actuator/health/readiness', '/api/actuator/metrics'):
                st, _, _ = request(act_path, {'Host': host})
                assert st == 404, (host, act_path, st)
        upgrade_headers = {
            'Connection': 'Upgrade', 'Upgrade': 'websocket',
            'Origin': f'http://qbank.local:{port}',
        }
        status, _, _ = request('/api/mobile/chat/ws?ticket=TEST_SECRET_TICKET', upgrade_headers)
        assert status == 101, status
        status, _, _ = request('/api/mobile/chat/ws?ticket=TEST_SECRET_TICKET', {'Host': f'admin.local:{port}', **upgrade_headers})
        assert status == 101, status
        for route in WS_ROUTES:
            query = '?ticket=TEST_SECRET_2FA_TICKET' if route.endswith('/2fa/events/ws') else ''
            status, _, _ = request(route + query, upgrade_headers)
            assert status == 101, (route, status)
            assert UPSTREAM_WS_REQUESTS[-1][1].get('Origin') == f'http://qbank.local:{port}', UPSTREAM_WS_REQUESTS[-1]
        statuses = [request('/api/mobile/admin/auth/login')[0] for _ in range(10)]
        assert 429 in statuses, statuses
        assert request('/api/mobile/admin/auth/login', {'Host': f'admin.local:{port}'})[0] == 429
        time.sleep(.1)
        log = (d / 'logs/access.log').read_text()
        assert 'TEST_SECRET_TICKET' not in log and 'TEST_SECRET_2FA_TICKET' not in log and '203.0.113.9' not in log, log
        print('NGINX proxy: syntax, headers, QBank and Moodle FastCGI XFF, chat/2FA/liveness WS 101, rate limit, log redaction OK')
    finally:
        proc.terminate()
        proc.wait(timeout=10)
        upstream.shutdown()
        fastcgi.shutdown()
        fastcgi.server_close()
