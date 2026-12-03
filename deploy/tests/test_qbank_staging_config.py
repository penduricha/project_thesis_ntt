#!/usr/bin/env python3
import importlib.util
import pathlib
import tempfile
import unittest

path = pathlib.Path(__file__).resolve().parents[1] / 'make_qbank_staging_config.py'
spec = importlib.util.spec_from_file_location('staging_config', path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class StagingConfigTest(unittest.TestCase):
    def test_enforce_only_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = pathlib.Path(tmp) / 'staging.conf'
            module.generate('staging.example.com', output)
            text = output.read_text()
            self.assertIn('server_name staging.example.com;', text)
            self.assertIn('include /etc/nginx/snippets/qbank-csp-enforce.conf.example;', text)
            self.assertNotIn('qbank-csp-report.conf;', text)
            self.assertNotIn('qbank.example.invalid', text)
            with self.assertRaises(FileExistsError):
                module.generate('other.example.com', output)
            self.assertEqual(output.read_text(), text)

    def test_bad_names_do_not_create_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = pathlib.Path(tmp) / 'staging.conf'
            for name in ['', '*.example.com', '127.0.0.1', 'https://example.com',
                         'a.example.com;return 200', 'qbank.example.invalid', 'UPPER.EXAMPLE.COM']:
                with self.subTest(name=name), self.assertRaises(ValueError):
                    module.generate(name, output)
                self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
