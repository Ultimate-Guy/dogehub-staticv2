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
# The SVG includes the branding script and CSS. The other files are key
# independently cached runtime assets, not an exhaustive dependency graph.
paths = ['index.svg', 'chunks/DBPK3IxI.js', 'chunks/fcuaFGHF.js',
         'sj2/adapter.js', 'sw.js', 'sj2-route/sw.js']
failed = False
for path in paths:
    expected = subprocess.check_output(['git', 'show', f'{sha}:{path}'])
    query = {'cosmic_release': sha}
    # Exercise the real wrapper's additional parameter without making it a
    # trusted login destination or including any credentials.
    if path == 'index.svg':
        query['cosmic_wrapper_return'] = 'https://cosmicpr-xy.v75.workers.dev/'
    url = base + quote(path, safe='/') + '?' + urlencode(query)
    try:
        with urlopen(Request(url, headers={'User-Agent': 'DogeHub-release-verification/1'}), timeout=30) as response:
            body = response.read()
            digest = hashlib.sha256(body).hexdigest()
            expected_digest = hashlib.sha256(expected).hexdigest()
            valid = response.status == 200 and digest == expected_digest
            print(f'{path}: status={response.status} sha256={digest} expected={expected_digest} '
                  f'cache={response.headers.get("X-Cache", "unknown")} age={response.headers.get("Age", "unknown")} '
                  f'{"MATCH" if valid else "MISMATCH"}', flush=True)
            failed |= not valid
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        print(f'{path}: request failed: {exc}', flush=True)
        failed = True
if failed:
    sys.exit('One or more release-keyed responses did not match the selected commit')
print('All selected release-keyed responses match the Git commit; this is not proof for every CDN edge or browser.')
