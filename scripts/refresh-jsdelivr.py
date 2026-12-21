#!/usr/bin/env python3
"""Purge changed runtime files at @main and verify their exact bytes on jsDelivr."""
import concurrent.futures
import hashlib
import os
from pathlib import Path
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import urlopen

root = Path(__file__).resolve().parent.parent
os.chdir(root)
base = 'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/'
purge = 'https://purge.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/'
runtime_roots = {'assets', 'chunks', 'q', 'x', 'y', 'z', 'sj2', 'sj2-route'}
runtime_files = {'index.svg', 'index.html', 'UqXob4bh.js', 'favicon.ico', 'icon.svg', 'logo.svg', 'loadersw.js', 'sw.js', 's_sw.js'}

def tracked(*args):
    return subprocess.check_output(['git', *args, '-z']).decode().split('\0')[:-1]

def runtime(name):
    path = Path(name)
    return (name in runtime_files or path.parts[0] in runtime_roots) and path.is_file()

before = os.environ.get('BEFORE', '')
if before and before.strip('0'):
    try:
        paths = tracked('diff', '--name-only', '--diff-filter=ACMRT', before, os.environ['GITHUB_SHA'])
    except subprocess.CalledProcessError:
        print('Previous commit unavailable; checking all runtime files.', flush=True)
        paths = tracked('ls-files')
else:
    paths = tracked('ls-files')
paths = sorted({p for p in paths if runtime(p)} | {'index.svg'})
expected = {p: hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in paths}
print(f'Purging and verifying {len(paths)} runtime file(s): {", ".join(paths)}', flush=True)

def request(url):
    with urlopen(url, timeout=30) as response:
        return response.read()

def purge_one(path):
    try:
        request(purge + quote(path, safe='/'))
        return None
    except (HTTPError, URLError, TimeoutError, OSError) as error:
        return str(error)

def check_one(path):
    try:
        actual = hashlib.sha256(request(base + quote(path, safe='/'))).hexdigest()
        return None if actual == expected[path] else f'expected {expected[path]}, got {actual}'
    except (HTTPError, URLError, TimeoutError, OSError) as error:
        return str(error)

def run_batch(fn, items):
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as executor:
        return dict(zip(items, executor.map(fn, items)))

remaining = paths
for attempt in range(1, 21):
    for path, error in run_batch(purge_one, remaining).items():
        if error:
            print(f'Purge request failed for {path}: {error}', flush=True)
    results = run_batch(check_one, remaining)
    remaining = [path for path, error in results.items() if error]
    for path, error in results.items():
        print(f'{path}: {error or "matches main exactly"}', flush=True)
    if not remaining:
        print('All requested @main assets match this main commit.', flush=True)
        break
    if attempt == 20:
        raise SystemExit('jsDelivr did not serve current bytes for: ' + ', '.join(remaining))
    time.sleep(60)
