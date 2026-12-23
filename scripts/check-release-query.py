#!/usr/bin/env python3
"""Verify release-keyed jsDelivr responses against one exact Git commit.

Read-only: does not purge, publish, or change any browser storage. A successful
check only describes the CDN responses reached by this runner at this time.
"""
import hashlib
import os
import re
import subprocess
import sys
from urllib.error import URLError, HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

sha = os.environ.get('RELEASE_SHA', '')
if not re.fullmatch(r'[0-9a-f]{40}', sha):
    sys.exit('RELEASE_SHA must be a full lowercase 40-character Git commit SHA')
subprocess.run(['git', 'cat-file', '-e', f'{sha}^{{commit}}'], check=True)
base = 'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/'
# Test the exact keys used by the gate import map, plus both Worker SVG
# variants. The branding script and stylesheet are inline in the SVG.
tracked = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', sha], text=True).splitlines()
modules = [p for p in tracked if p == 'UqXob4bh.js' or p == 'sj2/adapter.js' or (p.startswith('chunks/') and p.endswith('.js'))]
paths = [('index.svg', False), ('index.svg', True), *[(p, False) for p in modules]]
failed = False
for path, with_return in paths:
    expected = subprocess.check_output(['git', 'show', f'{sha}:{path}'])
    expected_digest = hashlib.sha256(expected).hexdigest()
    query = {'cosmic_release': sha} if path == 'index.svg' else {'cosmic_asset': expected_digest}
    if with_return:
        query['cosmic_wrapper_return'] = 'https://cosmicpr-xy.v75.workers.dev/'
    url = base + quote(path, safe='/') + '?' + urlencode(query)
    try:
        with urlopen(Request(url, headers={'User-Agent': 'DogeHub-release-verification/1'}), timeout=30) as response:
            body = response.read()
            digest = hashlib.sha256(body).hexdigest()
            valid = response.status == 200 and digest == expected_digest
            report = (f'{path}{" (with return hint)" if with_return else ""}: status={response.status} sha256={digest} expected={expected_digest} '
                      f'cache={response.headers.get("X-Cache", "unknown")} age={response.headers.get("Age", "unknown")} '
                      f'{"MATCH" if valid else "MISMATCH"}')
            print(f'::{"notice" if valid else "error"} title=CDN release bytes::{report}', flush=True)
            failed |= not valid
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        print(f'::error title=CDN release bytes::{path}: request failed: {exc}', flush=True)
        failed = True
if failed:
    sys.exit('One or more release-keyed responses did not match the selected commit')
print('All selected release-keyed responses match the Git commit; this is not proof for every CDN edge or browser.')
