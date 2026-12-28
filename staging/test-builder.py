#!/usr/bin/env python3
"""Offline staging generation checks; no real private endpoints or secrets."""
import json, pathlib, subprocess, sys, tempfile
root=pathlib.Path(__file__).resolve().parent.parent
builder=root/'staging/build-private-stage.py'
example=root/'staging/test-origins.example.json'

def run(config, out, expect=True):
    p=subprocess.run([sys.executable,str(builder),str(config),str(out)],cwd=root,text=True,capture_output=True)
    if (p.returncode == 0) != expect: raise AssertionError((p.returncode,p.stdout,p.stderr))
    return p
with tempfile.TemporaryDirectory(prefix='dogehub-stage-test-') as d:
    tmp=pathlib.Path(d); one=tmp/'one'; two=tmp/'two'
    run(example,one);run(example,two)
    assert (one/'manifest.json').read_bytes()==(two/'manifest.json').read_bytes(), 'build must be reproducible'
    run(example,one,False) # never overwrite an existing bundle
    config=json.loads(example.read_text())
    for changes in [
        {'asset':'https://cdn.jsdelivr.net'},
        {'cosmic':'https://cosmicv2.v75ultimate.workers.dev'},
        {'relay':config['asset']},
        {'companion':'http://stage.example.test'},
        {'asset':'https://stage.example.test/path'},
        {'asset':'https://user:password@stage.example.test'},
        {'asset':'https://stage.example.test:8443'},
        {'asset':'https://localhost'},
        {'asset':'https://stage.example.test/?x=1'},
    ]:
        bad=tmp/'invalid.json';bad.write_text(json.dumps(config|changes));run(bad,tmp/'invalid-output',False)
    for filename in ['asset-worker.mjs','companion.mjs','relay-worker.mjs']:
        subprocess.run(['node','--check',str(one/filename)],cwd=root,check=True)
    subprocess.run(['node',str(root/'staging/test-private-stage.mjs'),str(one)],cwd=root,check=True)
print('PASS: reproducible pinned staging draft, invalid origins rejected, no overwrite')
