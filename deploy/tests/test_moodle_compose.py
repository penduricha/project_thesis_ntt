#!/usr/bin/env python3
"""Static Compose wiring regression checks; not a Docker/Moodle integration test."""
from pathlib import Path
import xml.etree.ElementTree as ET
import yaml

ROOT = Path(__file__).resolve().parents[2]
deploy = ROOT / 'deploy'
compose = yaml.safe_load((deploy / 'docker-compose.yml').read_text())
services = compose['services']
nginx = services['nginx']['volumes']
php = services['moodle_php']
cron = services['moodle_cron']
public = '../php_moodle_503/moodle-latest-503/moodle/public:/var/www/moodle/public:ro'
config = './moodle/config.docker.php:/var/www/moodle/config.php:ro'
assert public in nginx
assert config in php['volumes'] and config in cron['volumes']
assert php['environment'] == cron['environment']
assert set(php['environment']) == {'MOODLE_DB_HOST', 'MOODLE_DB_PORT', 'MOODLE_DB_NAME',
                                  'MOODLE_DB_USER', 'MOODLE_DB_PASS', 'MOODLE_WWWROOT'}
assert 'moodle_data:/var/www/moodledata' in php['volumes'] and 'moodle_data:/var/www/moodledata' in cron['volumes']
assert not any('moodledata' in v or '/var/www/moodle/config.php' in v for v in nginx)
dockerfile = (deploy / 'moodle/Dockerfile').read_text()
assert '        mysqli \\' in dockerfile
for name in php['environment']:
    assert f'env[{name}] = ${name}' in dockerfile, name
assert "echo 'clear_env = yes'" in dockerfile
assert 'zzz-moodle-env.conf' in dockerfile

# The disposable CI harness imports one synthetic question through Moodle's real qformat_xml.
fixture = ET.parse(deploy / 'tests/fixtures/moodle-multichoice-smoke.xml').getroot()
question = fixture.find("question[@type='multichoice']")
assert question is not None
answers = question.findall('answer')
assert len(answers) == 4 and sum(float(answer.get('fraction', '0')) == 100 for answer in answers) == 1
smoke = (deploy / 'tests/ci_moodle_compose_smoke.sh').read_text()
assert 'qformat_xml' in smoke and 'importpreprocess()' in smoke and 'importprocess()' in smoke
assert 'moodle-multichoice-smoke.xml' in smoke
print('Moodle Compose/import harness: static checks OK (not runtime integration)')
