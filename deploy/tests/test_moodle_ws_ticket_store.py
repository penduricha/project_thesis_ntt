#!/usr/bin/env python3
"""Disposable Redis + separate PHP processes; tests the store, not Moodle sessions or WS servers."""
import os
import pathlib
import socket
import subprocess
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[2]
FIXTURE = ROOT / 'deploy/tests/ws_ticket_store_fixture.php'
subprocess.run(['php', '-r', 'exit(extension_loaded("redis") ? 0 : 1);'], check=True)
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
env = {**os.environ, 'TEST_REDIS_PORT': str(port), 'TEST_TICKET': 'non-secret-concurrency-fixture'}
with tempfile.TemporaryDirectory() as tmp:
    redis = subprocess.Popen(['redis-server', '--bind', '127.0.0.1', '--port', str(port),
                              '--save', '', '--appendonly', 'no', '--dir', tmp],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if redis.poll() is not None:
                raise RuntimeError('Disposable Redis could not start')
            try:
                with socket.create_connection(('127.0.0.1', port), timeout=.1):
                    break
            except OSError:
                time.sleep(.05)
        else:
            raise RuntimeError('Disposable Redis did not listen')

        def invoke(mode):
            return subprocess.check_output(['php', str(FIXTURE), mode], env=env, text=True).strip()

        assert invoke('register') == 'yes'
        assert invoke('register') == 'no', 'duplicate registration must fail'
        children = [subprocess.Popen(['php', str(FIXTURE), 'consume'], env=env, stdout=subprocess.PIPE, text=True)
                    for _ in range(8)]
        results = [child.communicate(timeout=10)[0].strip() for child in children]
        assert all(child.returncode == 0 for child in children)
        assert results.count('yes') == 1 and results.count('no') == 7, results
        assert invoke('consume') == 'no', 'replay after process restart must fail'
        assert invoke('register') == 'yes'
        redis.terminate()
        redis.wait(timeout=5)
        assert invoke('consume') == 'unavailable', 'Redis outage must not authorize'
        assert invoke('register') == 'unavailable', 'Redis outage must not issue'
        print('PASS: Redis-backed WS ticket store, 8 PHP processes and outage; no live Moodle/logout/WS test')
    finally:
        if redis.poll() is None:
            redis.terminate()
            redis.wait(timeout=5)
