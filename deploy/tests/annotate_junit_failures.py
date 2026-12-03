#!/usr/bin/env python3
"""Report failing test names and short error text in CI annotations."""
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

found = False
for path in sorted(Path(sys.argv[1]).glob('TEST-*.xml')):
    root = ET.parse(path).getroot()
    for test in root.iter('testcase'):
        for failure in list(test.findall('failure')) + list(test.findall('error')):
            found = True
            name = test.get('classname', '') + '.' + test.get('name', '')
            # Test-only messages; escaped for Actions workflow commands.
            message = (failure.get('message') or (failure.text or '').split('\n')[0])[:800]
            message = message.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
            print(f'::error::{name}: {message}')
            # The top-level Spring context error often hides the useful cause.
            # Only print exception lines from test failures, not request bodies/logs.
            causes = [line.strip()[:500] for line in (failure.text or '').splitlines()
                      if line.strip().startswith('Caused by:')]
            for cause in causes[-3:]:
                cause = cause.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
                print(f'::error::{name}: {cause}')
if not found:
    print('::error::Gradle failed before generating a failing JUnit XML result; inspect runner log.')
