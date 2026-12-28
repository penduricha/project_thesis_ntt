#!/usr/bin/env python3
"""Create an opt-in QBank staging NGINX vhost; never reloads NGINX or deploys it.

Based on the existing direct-TLS-edge example. Certificates, firewall, backend,
DNS and the snippets directory must already be provisioned independently.
"""
import argparse
import ipaddress
import pathlib
import re
import sys

TEMPLATE = pathlib.Path(__file__).resolve().parent / 'nginx/production/qbank.conf.example'
HOST = re.compile(r'(?=.{1,253}\Z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z')


def generate(fqdn, output):
    if not HOST.fullmatch(fqdn) or fqdn.endswith('.invalid'):
        raise ValueError('Expected a lowercase FQDN (not an IP, wildcard or .invalid placeholder)')
    try:
        ipaddress.ip_address(fqdn)
    except ValueError:
        pass
    else:
        raise ValueError('Expected an FQDN, not an IP address')
    text = TEMPLATE.read_text(encoding='utf-8')
    placeholder = 'qbank.example.invalid'
    enforced_csp = 'include /etc/nginx/snippets/qbank-csp-enforce.conf.example;'
    report_only_csp = 'include /etc/nginx/snippets/qbank-csp-report.conf;'
    if placeholder not in text or text.count(enforced_csp) != 1 or report_only_csp in text:
        raise ValueError('Template must use the enforce-only staging CSP; inspect before generating')
    text = text.replace(placeholder, fqdn)
    with pathlib.Path(output).open('x', encoding='utf-8') as file:
        file.write(text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fqdn', required=True, help='Dedicated staging FQDN, e.g. staging.example.com')
    parser.add_argument('--output', required=True, help='New output file; existing files are never overwritten')
    args = parser.parse_args()
    try:
        generate(args.fqdn, args.output)
    except (ValueError, OSError) as error:
        print(f'Cannot generate staging config: {error}', file=sys.stderr)
        return 1
    print('Staging file created. Not deployed: review, provision valid certs, run nginx -t and test before reload.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
