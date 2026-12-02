#!/usr/bin/env python3
"""HTTP smoke against the freshly installed CI Moodle; no external hosts."""
import http.cookiejar
import json
import re
import urllib.error
import urllib.parse
import urllib.request

BASE = 'http://moodle.local:8001'
jar = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(jar))

def get(path):
    try:
        with opener.open(BASE + path, timeout=30) as response:
            return response.status, response.url, response.read().decode('utf-8', errors='replace')
    except urllib.error.HTTPError as error:
        return error.code, error.url, error.read().decode('utf-8', errors='replace')

status, _, body = get('/__ntt_ci_probe.php/check/file.jpg')
assert status == 200, (status, body[:200])
probe = json.loads(body)
assert probe == {'sapi': 'fpm-fcgi', 'db_env_ok': True, 'server_port': '8001', 'path_info': '/check/file.jpg'}, probe

# An anonymous visitor must not reach the protected administration screen.
status, url, body = get('/admin/search.php')
assert (status == 403 or (status == 200 and '/login/' in url)), ('guest admin access', status, url)
assert '/login/logout.php' not in body, 'guest unexpectedly authenticated'

status, url, body = get('/login/index.php')
if status != 200:
    # Reveal only cookie names and a redirect URL, never cookie values.
    links = re.findall(r'(?:href|content)=["\']([^"\']+)', body)
    raise AssertionError((status, url, [cookie.name for cookie in jar], links[:3]))
match = re.search(r'<input[^>]*name=["\']logintoken["\'][^>]*value=["\']([^"\']+)', body)
assert match, 'Moodle login token missing'
# A rejected password must not create an authenticated session.
wrong = urllib.request.Request(BASE + '/login/index.php', data=urllib.parse.urlencode({
    'username': 'admin', 'password': 'invalid-ci-password', 'logintoken': match.group(1),
}).encode())
with opener.open(wrong, timeout=30) as response:
    body = response.read().decode('utf-8', errors='replace')
    assert '/login/logout.php' not in body, 'wrong password authenticated'
status, _, body = get('/login/index.php')
assert status == 200, status
match = re.search(r'<input[^>]*name=["\']logintoken["\'][^>]*value=["\']([^"\']+)', body)
assert match, 'Moodle login token missing after failed login'
request = urllib.request.Request(BASE + '/login/index.php', data=urllib.parse.urlencode({
    'username': 'admin', 'password': 'Ci-only-Admin123!', 'logintoken': match.group(1),
}).encode())
with opener.open(request, timeout=30) as response:
    page = response.read().decode('utf-8', errors='replace')
    assert response.status == 200, response.status
    assert '/login/logout.php' in page, 'admin login did not reach an authenticated page'
# These paths must never reveal the configuration or CLI code.
for path in ('/config.php', '/config.php/file.jpg', '/admin/cli/cron.php', '/moodledata/'):
    status, _, body = get(path)
    assert status in (403, 404), (path, status, body[:100])
status, _, _ = get('/pix/moodlelogo.svg')
assert status == 200, ('static Moodle asset', status)
print('PASS: real MariaDB + Moodle install, FPM env, slash arguments, guest denial, wrong/correct login, static and denied paths')
