#!/usr/bin/env python3
"""Run Lua extracted from PHP against disposable Redis; not a PHP/Moodle/WS integration test."""
import pathlib
import re
import socket
import subprocess
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parents[2]
source = (ROOT / 'php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/classes/redis_store.php').read_text()
method = source.split('public function consume_ws_ticket', 1)[1].split('\n    }', 1)[0]
match = re.search(r'->eval\("([^"\n]*)"\s*\.\s*\n\s*"([^"\n]*)"', method)
if not match:
    raise RuntimeError('Cannot extract production Lua; update test deliberately')
script = ''.join(match.groups())
with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
with tempfile.TemporaryDirectory() as tmp:
    lua = pathlib.Path(tmp) / 'ticket.lua'
    lua.write_text(script)
    server = subprocess.Popen(['redis-server', '--bind', '127.0.0.1', '--port', str(port),
                               '--save', '', '--appendonly', 'no', '--dir', tmp],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if server.poll() is not None:
                raise RuntimeError('Redis failed to start')
            try:
                with socket.create_connection(('127.0.0.1', port), timeout=.1):
                    break
            except OSError:
                time.sleep(.05)
        else:
            raise RuntimeError('Redis did not listen')
        cli = ['redis-cli', '-h', '127.0.0.1', '-p', str(port), '--raw']
        subprocess.run(cli + ['SET', 'test:ticket', '1', 'EX', '30'], check=True, stdout=subprocess.DEVNULL)
        contenders = [subprocess.Popen(cli + ['--eval', str(lua), 'test:ticket'], stdout=subprocess.PIPE, text=True)
                      for _ in range(8)]
        values = [p.communicate(timeout=10)[0].strip() for p in contenders]
        assert all(p.returncode == 0 for p in contenders)
        assert values.count('1') == 1 and values.count('0') == 7, values
        subprocess.run(cli + ['SET', 'test:ticket', 'unexpected'], check=True, stdout=subprocess.DEVNULL)
        assert subprocess.check_output(cli + ['--eval', str(lua), 'test:ticket'], text=True).strip() == '0'
        print('PASS: extracted Lua atomic consume across 8 Redis clients; not PHP/Moodle/WS integration')
    finally:
        server.terminate()
        server.wait(timeout=5)
