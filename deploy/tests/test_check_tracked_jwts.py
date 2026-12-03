#!/usr/bin/env python3
import pathlib
import subprocess
import sys
import tempfile
import unittest

CHECK = pathlib.Path(__file__).with_name('check_tracked_jwts.py')


class JwtCheckTest(unittest.TestCase):
    def test_finds_candidate_without_printing_it(self):
        candidate = 'eyJ' + 'A' * 18 + '.' + 'B' * 18 + '.' + 'C' * 18
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / 'fixture.txt'
            path.write_text('hello\n' + candidate + '\n')
            result = subprocess.run([sys.executable, str(CHECK), str(path)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 1)
            self.assertIn('fixture.txt:2', result.stderr)
            self.assertNotIn(candidate, result.stdout + result.stderr)
            path.write_text('Authorization: Bearer <test-token>\n')
            result = subprocess.run([sys.executable, str(CHECK), str(path)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0)


if __name__ == '__main__':
    unittest.main()
