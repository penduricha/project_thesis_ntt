#!/usr/bin/env python3
"""Exercise AuthSessionStore's actual Lua text against a disposable Redis.

Needs redis-server and redis-cli in PATH (or REDIS_SERVER / REDIS_CLI).
This tests Redis script semantics, not the Spring integration or deployment.
"""
import ast
import concurrent.futures
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time

source = (Path(__file__).resolve().parents[1] / 'src/main/java/com/example/be_web_qbank/security/AuthSessionStore.java').read_text()
def script(name):
    m = re.search(r'\b' + name + r' = new DefaultRedisScript<>\((.*?), Long\.class\);', source, re.S)
    if not m:
        raise AssertionError(f'{name} not found')
    return ''.join(ast.literal_eval(token) for token in re.findall(r'"(?:[^"\\]|\\.)*"', m.group(1)))

scripts = {name: script(name) for name in ('OPEN', 'ACTIVE', 'TOUCH', 'REVOKE', 'REVOKED')}
server_bin = os.environ.get('REDIS_SERVER') or shutil.which('redis-server')
cli_bin = os.environ.get('REDIS_CLI') or shutil.which('redis-cli')
if not server_bin or not cli_bin:
    raise SystemExit('Set REDIS_SERVER and REDIS_CLI to installed Redis binaries')

with tempfile.TemporaryDirectory(prefix='web-session-rollout-') as directory:
    socket = str(Path(directory) / 'redis.sock')
    process = subprocess.Popen([server_bin, '--port', '0', '--unixsocket', socket, '--save', '', '--appendonly', 'no'], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    def run(*args):
        return subprocess.check_output([cli_bin, '-s', socket, '--raw', *map(str, args)], text=True).strip()
    try:
        for _ in range(100):
            if process.poll() is not None:
                raise RuntimeError('Redis exited before startup: ' + process.stderr.read().decode())
            if os.path.exists(socket):
                try:
                    if run('PING') == 'PONG': break
                except subprocess.CalledProcessError: pass
            time.sleep(.05)
        else: raise RuntimeError('Redis startup timed out')
        def keys(sid):
            return [f'auth:session:{{7}}:{sid}', 'auth:mobile:{7}', 'auth:mobile-info:{7}', f'auth:revoked:{{7}}:{sid}']
        def call(name, sid, *args):
            return int(run('EVAL', scripts[name], 4, *keys(sid), *args))
        ttl = '2592000'
        assert call('OPEN', 'old', 'WEB', 'old', ttl, '{}', 'WEB') == 1
        assert call('OPEN', 'phone', 'MOBILE', 'phone', ttl, '{}', 'MOBILE') == 1
        assert call('ACTIVE', 'old', 'WEB', 'old', 'WEB') == 1
        assert call('ACTIVE', 'old', 'WEB', 'old', 'WEB:COOKIE1') == 0
        assert call('TOUCH', 'old', 'WEB', 'old', ttl, 'WEB:COOKIE1') == 0
        assert call('REVOKE', 'old', 'WEB', 'old', ttl, 'WEB:COOKIE1') == 0
        assert call('ACTIVE', 'phone', 'MOBILE', 'phone', 'MOBILE') == 1
        assert call('OPEN', 'new', 'WEB', 'new', ttl, '{}', 'WEB:COOKIE1') == 1
        assert call('ACTIVE', 'new', 'WEB', 'new', 'WEB:COOKIE1') == 1
        assert call('ACTIVE', 'new', 'WEB', 'new', 'WEB') == 0
        assert call('TOUCH', 'new', 'WEB', 'new', ttl, 'WEB:COOKIE1') == 1
        assert call('REVOKE', 'new', 'WEB', 'new', ttl, 'WEB:COOKIE1') == 1
        assert call('ACTIVE', 'new', 'WEB', 'new', 'WEB:COOKIE1') == 0
        assert call('REVOKED', 'new', 'WEB') == 1
        assert call('ACTIVE', 'phone', 'MOBILE', 'phone', 'MOBILE') == 1
        # Existing MOBILE exclusivity remains atomic under concurrent opens.
        def open_mobile(n): return call('OPEN', f'm{n}', 'MOBILE', f'm{n}', ttl, '{}', 'MOBILE')
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
            assert list(executor.map(open_mobile, range(8))) == [0] * 8
        print('Redis Lua rollout markers, legacy rejection, new session lifecycle, and mobile isolation passed')
    finally:
        process.terminate()
        try: process.wait(timeout=5)
        except subprocess.TimeoutExpired: process.kill(); process.wait()
