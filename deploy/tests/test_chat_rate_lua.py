#!/usr/bin/env python3
"""Exercise the Lua actually embedded in ChatRateLimiter against an isolated Redis.

Requires redis-server and redis-cli on PATH (or REDIS_SERVER/REDIS_CLI paths).
Does not test Spring, servlet filters or the production Redis deployment.
"""
import concurrent.futures
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time

root = Path(__file__).resolve().parents[2]
source = (root / 'be-web-admin/src/main/java/com/example/be_web_admin/chat/service/ChatRateLimiter.java').read_text()
match = re.search(r'RESERVE = new DefaultRedisScript<>\((.*?)Long.class\);', source, re.S)
assert match
script = ''.join(re.findall(r'"([^"]*)"', match.group(1)))
assert 'redis.call' in script
server = os.environ.get('REDIS_SERVER', 'redis-server')
cli = os.environ.get('REDIS_CLI', 'redis-cli')
with tempfile.TemporaryDirectory(prefix='ntt-chat-redis-') as temp:
    sock = str(Path(temp) / 'redis.sock')
    proc = subprocess.Popen([server, '--port', '0', '--unixsocket', sock, '--save', '', '--appendonly', 'no'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if os.path.exists(sock):
                break
            if proc.poll() is not None:
                raise RuntimeError('redis-server exited')
            time.sleep(.02)
        def call(*args):
            return subprocess.check_output([cli, '-s', sock, '--raw', *args], text=True).strip()
        def reserve(_):
            return int(call('EVAL', script, '1', 'test:chat', '5', '60'))
        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
            results = list(pool.map(reserve, range(40)))
        assert results.count(0) == 5, results
        assert all(1 <= n <= 60 for n in results if n != 0), results
        assert 1 <= int(call('TTL', 'test:chat')) <= 60
        call('PERSIST', 'test:chat')
        assert 1 <= reserve(0) <= 60  # repairs keys left without TTL by old implementation
        assert 1 <= int(call('TTL', 'test:chat')) <= 60
        print('Chat Lua: exactly 5 admissions from 40 concurrent calls, TTL and repair OK')
    finally:
        proc.terminate()
        proc.wait(timeout=5)
