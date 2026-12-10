#!/usr/bin/env python3
"""HTTP smoke against the freshly installed CI Moodle; no external hosts."""
import http.cookiejar
from html.parser import HTMLParser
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
        with opener.open(BASE + path, timeout=90) as response:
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

# Request the actual Moodle-compiled child-theme CSS. This is an HTTP/SCSS smoke test,
# not a browser layout or a real quiz attempt.
status, _, theme_css = get('/theme/styles.php?theme=ntt&rev=-1&type=all')
assert status == 200, ('NTT stylesheet HTTP status', status)
# f4beba957: assertion này ĐỎ vì từ commit cc095c63 theme đã đổi sang selector có tổ tiên:
#   body.uses-drawers:has(#page.drawers) #page-wrapper #theme_boost-drawers-courseindex.drawer.drawer-left.show { left: 0; ... }
# (xem $ntt-shell/$ntt-drawer-left-id trong _layout-shell.scss). Chuỗi cũ
# '#theme_boost-drawers-courseindex.drawer-left.show' không còn xuất nguyên văn — kiểm cả hai dạng,
# cộng thêm margin của #page khi mở drawer, tức phần mà bài test thật sự muốn bảo vệ.
assert '#theme_boost-drawers-courseindex' in theme_css, 'NTT course-index drawer SCSS missing from compiled theme'
assert '.drawer.drawer-left.show' in theme_css, 'NTT drawer-open rule missing from compiled theme'
assert 'show-drawer-right' in theme_css, 'NTT #page drawer margin rule missing from compiled theme'
assert 'ntt-primary' in theme_css, 'NTT tokens missing from compiled theme'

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
# Exercise the real PHP template and Moodle import-map loader for the React island.
status, _, page = get('/local/nttchat/index.php')
assert status == 200, ('group page', status)

class ReactPageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.props = None
        self.in_import_map = False
        self.import_map_text = ''

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('data-react-component') == '@moodle/lms/local_nttchat/GroupFilter':
            self.props = json.loads(attrs['data-react-props'])
        if tag == 'script' and attrs.get('type') == 'importmap':
            self.in_import_map = True

    def handle_data(self, data):
        if self.in_import_map:
            self.import_map_text += data

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_import_map = False

parsed = ReactPageParser()
parsed.feed(page)
assert parsed.props and parsed.props.get('label') and parsed.props.get('nomatches'), 'React filter props missing'
imports = json.loads(parsed.import_map_text)['imports']
module_url = urllib.parse.urljoin(BASE, imports['@moodle/lms/'] + 'local_nttchat/GroupFilter')
assert urllib.parse.urlsplit(module_url).netloc == urllib.parse.urlsplit(BASE).netloc, module_url
with opener.open(module_url, timeout=30) as response:
    module = response.read().decode('utf-8')
    assert response.status == 200 and 'react' in module, 'React component module unavailable'

# These paths must never reveal the configuration or CLI code.
for path in ('/config.php', '/config.php/file.jpg', '/admin/cli/cron.php', '/moodledata/'):
    status, _, body = get(path)
    assert status in (403, 404), (path, status, body[:100])
status, _, _ = get('/pix/moodlelogo.svg')
assert status == 200, ('static Moodle asset', status)
print('PASS: real MariaDB + Moodle install, NTT theme CSS, FPM env, slash arguments, guest denial, wrong/correct login, static and denied paths')
