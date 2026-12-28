#!/usr/bin/env python3
"""Draft staging-only bundle builder. Never run against production origins.

Usage: python3 staging/build-private-stage.py CONFIG.json EMPTY_OUTPUT_DIR
Reads only the pinned DogeHub Git tree; does not deploy or use credentials.
"""
import base64, hashlib, io, json, pathlib, re, subprocess, sys, tarfile, tempfile
from urllib.parse import urlsplit

PIN = '4a289615d71d4eb6e39a8bec2c88eecc78200ddb'
REPO = pathlib.Path(__file__).resolve().parent.parent
PRODUCTION_HOSTS = {'cdn.jsdelivr.net', 'ultimate-guy.github.io', 'cosmicv2.v75ultimate.workers.dev', 'cosmicpr-xy.v75.workers.dev', 'github.com', 'api.github.com'}
NAMES = ('asset', 'relay', 'companion', 'cosmic')


def origin(s):
    if not isinstance(s, str): raise ValueError('origins must be strings')
    u = urlsplit(s)
    if u.scheme != 'https' or not u.hostname or u.username or u.password or u.port or u.path not in ('', '/') or u.query or u.fragment:
        raise ValueError('each origin must be an exact HTTPS origin without path, port, query, fragment or credentials')
    host = u.hostname.lower()
    labels = host.split('.')
    if len(host) > 253 or any(not re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?', label) for label in labels):
        raise ValueError('origin hostname must be a valid ASCII DNS name')
    if host in PRODUCTION_HOSTS or host == 'localhost' or '.' not in host or host.endswith('.localhost'):
        raise ValueError('production, local and non-public origins are prohibited')
    return 'https://' + host


def replace_once(text, old, new, label):
    if text.count(old) != 1: raise ValueError(f'{label}: expected exactly one matching source fragment')
    return text.replace(old, new)


def sha(data): return hashlib.sha256(data).hexdigest()


def build(config, dest):
    if set(config) != set(NAMES): raise ValueError('config must have exactly asset, relay, companion, cosmic')
    origins = {k: origin(config[k]) for k in NAMES}
    if len(set(origins.values())) != len(NAMES): raise ValueError('origins must be distinct')
    if dest.exists(): raise ValueError('output must not already exist')
    actual = subprocess.check_output(['git', 'rev-parse', '--verify', PIN+'^{commit}'], cwd=REPO, text=True).strip()
    if actual != PIN: raise ValueError('pinned Git commit is not available')
    archive = subprocess.check_output(['git','archive','--format=tar', PIN], cwd=REPO)
    with tempfile.TemporaryDirectory(prefix='dogehub-stage-') as tmp:
        root=pathlib.Path(tmp)
        with tarfile.open(fileobj=io.BytesIO(archive)) as tf:
            for member in tf.getmembers():
                if not (member.isfile() or member.isdir()) or member.name.startswith('/') or '..' in pathlib.PurePosixPath(member.name).parts:
                    raise ValueError('unsafe archive member')
            tf.extractall(root)
        gate=root/'cosmic-gate.js'; text=gate.read_text()
        text=replace_once(text, "const COSMIC = 'https://cosmicv2.v75ultimate.workers.dev';", 'const COSMIC = '+json.dumps(origins['cosmic'])+';', 'Cosmic gate origin')
        old="""  function checkPageUrl() {
    const m = location.pathname.match(/^\\/gh\\/([^/]+)\\/([^@/]+)@/);
    if (location.hostname !== 'cdn.jsdelivr.net' || !m) return null;
    return 'https://' + m[1].toLowerCase() + '.github.io/' + m[2] + '/';
  }"""
        new='  function checkPageUrl() {\n    return location.origin === '+json.dumps(origins['asset'])+' ? '+json.dumps(origins['relay']+'/')+' : null;\n  }'
        text=replace_once(text,old,new,'gate relay check');gate.write_text(text)
        relay=(root/'index.html').read_text()
        relay=replace_once(relay,"const COSMIC = 'https://cosmicv2.v75ultimate.workers.dev';",'const COSMIC = '+json.dumps(origins['cosmic'])+';','relay Cosmic origin')
        relay=replace_once(relay,"const ALLOWED_PARENTS = ['https://cdn.jsdelivr.net'];",'const ALLOWED_PARENTS = ['+json.dumps(origins['asset'])+'];','relay allowed parent')
        body=root/'scripts/svg-body.html'; body_text=body.read_text()
        body_text=replace_once(body_text,'https://cosmicv2.v75ultimate.workers.dev/apps/cosmic-pr-xy/login.html', origins['cosmic']+'/apps/cosmic-pr-xy/login.html','fallback login URL')
        body.write_text(body_text)
        subprocess.run([sys.executable, str(root/'scripts/build-index-svg.py')], cwd=root, check=True, stdout=subprocess.DEVNULL)
        paths=[]
        for name in ('assets','chunks','q','sj2','sj2-route','x','y','z'):
            paths.extend(p for p in (root/name).rglob('*') if p.is_file())
        for name in ('index.svg','UqXob4bh.js','favicon.ico','icon.svg','logo.svg','loadersw.js','s_sw.js','sw.js'):
            p=root/name
            if not p.is_file(): raise ValueError('missing runtime asset '+name)
            paths.append(p)
        assets={str(p.relative_to(root)):p.read_bytes() for p in paths}
        assets=dict(sorted(assets.items()))
        forbidden=[b'cosmicv2.v75ultimate.workers.dev',b'cosmicpr-xy.v75.workers.dev',b'ultimate-guy.github.io',b'cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2']
        for name,data in assets.items():
            if any(value in data for value in forbidden): raise ValueError('production endpoint remains in runtime asset: '+name)
        manifest={p:sha(v) for p,v in assets.items()}
        worker=(root/'workers/private-frame/release-worker.mjs').read_text()
        old="const CDN = 'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';"
        worker=replace_once(worker,old,'// CDN_URL is read from a staging Worker secret.','worker CDN')
        worker=replace_once(worker,"const REFS = 'https://github.com/Ultimate-Guy/dogehub-staticv2/info/refs?service=git-upload-pack';\nconst API = 'https://api.github.com/repos/Ultimate-Guy/dogehub-staticv2/commits/main';\n",'', 'upstream ref constants')
        if worker.count("'https://cdn.jsdelivr.net'") != 2: raise ValueError('unexpected handoff origin occurrences')
        worker=worker.replace("'https://cdn.jsdelivr.net'", '/*ASSET_ORIGIN*/')
        worker=replace_once(worker, 'if (target.href !== CDN) return null;', "if (target.protocol !== 'https:' || target.username || target.password) return null;", 'worker CDN config validation')
        start=worker.index('async function checkedFetch('); end=worker.index('export default {',start)
        verification='''function releaseUrl(key, returnTo, cdn) {
  const target = new URL(cdn);
  target.searchParams.set('cosmic_release', key);
  target.searchParams.set('cosmic_wrapper_return', returnTo);
  return target;
}
async function verifiedRelease(env, cdn) {
  if (!env.ASSET_SERVICE || typeof env.ASSET_SERVICE.fetch !== 'function') throw new Error('missing staging asset binding');
  const response = await env.ASSET_SERVICE.fetch(new Request(cdn));
  if (!response.ok || response.redirected) throw new Error('staging launcher unavailable');
  const data = await response.arrayBuffer();
  if (!data.byteLength || data.byteLength > 2_000_000) throw new Error('invalid launcher size');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hex = [...digest].map(x=>x.toString(16).padStart(2,'0')).join('');
  if (hex !== INDEX_DIGEST) throw new Error('staging launcher mismatch');
  return {key:PINNED_COMMIT, mode:'staging-pinned'};
}
'''
        worker=worker[:start]+verification+worker[end:]
        header='// STAGING ONLY: generated from an immutable DogeHub revision.\nconst PINNED_COMMIT = '+json.dumps(PIN)+';\nconst INDEX_DIGEST = '+json.dumps(manifest['index.svg'])+';\nconst EXPECTED_WORKER_HASH = '+json.dumps(sha(origins['companion'].encode()))+';\nconst EXPECTED_PARENT_HASH = '+json.dumps(sha(origins['cosmic'].encode()))+';\nconst EXPECTED_CDN_HASH = '+json.dumps(sha((origins['asset']+'/index.svg').encode()))+';\nasync function matchesPinned(value,expected){ if(typeof value!=="string")return false;const a=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));return [...a].map(x=>x.toString(16).padStart(2,"0")).join("")===expected;}\n'
        worker=header+worker
        worker=replace_once(worker,'    const config = loadConfig(env);\n    if (!config)',"    const config = loadConfig(env);\n    if (!config || !await matchesPinned(new URL(request.url).origin,EXPECTED_WORKER_HASH) || !await matchesPinned(config.parentOrigin,EXPECTED_PARENT_HASH) || !await matchesPinned(config.target,EXPECTED_CDN_HASH)) return new Response('Staging configuration unavailable', {status:503, headers:{'Cache-Control':'no-store'}});\n    if (!config)",'worker origin guard')
        a=worker.index('    let release;\n    try { release = await verifiedRelease('); b=worker.index('    const target = releaseUrl(',a)
        worker=worker[:a]+"    let release;\n    try { release = await verifiedRelease(env, config.target); }\n    catch (_) { return new Response('Staging launcher verification failed.', {status:503, headers:{'Cache-Control':'no-store'}}); }\n"+worker[b:]
        worker=replace_once(worker, 'const target = releaseUrl(release.key, returnTo);', 'const target = releaseUrl(release.key, returnTo, config.target);', 'staging target URL')
        worker=replace_once(worker, "HANDOFF_SCRIPT.replace('/*PARENT_ORIGIN*/', JSON.stringify(config.parentOrigin))", "HANDOFF_SCRIPT.replace('/*PARENT_ORIGIN*/', JSON.stringify(config.parentOrigin)).replaceAll('/*ASSET_ORIGIN*/', JSON.stringify(config.targetOrigin))", 'staging handoff origin')
        if any(x in worker for x in ('contentRelease(', 'gitRef(', 'apiRef(', 'cdn.jsdelivr.net','github.com/Ultimate-Guy')): raise ValueError('unexpected production fallback in staging companion')
        dest.mkdir(parents=True)
        for name, data in assets.items():
            path=dest/'assets'/name;path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(data)
        (dest/'companion.mjs').write_text(worker)
        (dest/'relay.html').write_text(relay)
        scripts=re.findall(r'<script>(.*?)</script>',relay,re.DOTALL)
        if len(scripts)!=1: raise ValueError('expected exactly one relay script')
        script_hash=base64.b64encode(hashlib.sha256(scripts[0].encode()).digest()).decode()
        csp="default-src 'none'; script-src 'sha256-"+script_hash+"'; style-src 'unsafe-inline'; frame-src "+origins['cosmic']+"; frame-ancestors "+' '.join([origins['asset'],origins['companion'],origins['cosmic']])+"; base-uri 'none'; form-action 'none'"
        relay_worker=("// STAGING ONLY: exact host and explicit ancestor policy.\nconst ORIGIN = "+json.dumps(origins['relay'])+";\nconst HTML = "+json.dumps(relay)+";\nconst CSP = "+json.dumps(csp)+";\n"+
            "export default {async fetch(request){const u=new URL(request.url); if(u.origin!==ORIGIN || u.pathname!=='/' || u.search) return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}}); if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});return new Response(request.method==='HEAD'?null:HTML,{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':CSP,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'}})}};\n")
        (dest/'relay-worker.mjs').write_text(relay_worker)
        # Asset Worker verifies every exact path and content against this generated
        # manifest. ASSETS is the static-assets binding; ASSET_SERVICE on the
        # companion is a service binding to this Worker (not an Access bypass URL).
        template=(REPO/'staging'/'private-asset-worker.template.mjs').read_text()
        template=replace_once(template,'/*STAGING_MANIFEST*/',json.dumps(manifest,sort_keys=True,separators=(',',':')),'asset manifest')
        template=replace_once(template,'/*STAGING_ASSET_ORIGIN*/',json.dumps(origins['asset']),'asset origin')
        (dest/'asset-worker.mjs').write_text(template)
        # No routes, custom domains or secrets are installed by these configs.
        # The operator must confirm the names do not already exist, disable
        # public previews, and protect staging routes before any deployment.
        common='compatibility_date = "2025-05-05"\nworkers_dev = false\npreview_urls = false\n'
        (dest/'assets.wrangler.toml').write_text('name = "dogehub-pr40-stage-assets"\nmain = "asset-worker.mjs"\n'+common+'\n[assets]\ndirectory = "./assets"\nbinding = "ASSETS"\nrun_worker_first = true\n')
        (dest/'relay.wrangler.toml').write_text('name = "dogehub-pr40-stage-relay"\nmain = "relay-worker.mjs"\n'+common)
        (dest/'companion.wrangler.toml').write_text('name = "dogehub-pr40-stage-companion"\nmain = "companion.mjs"\n'+common+'\n[[services]]\nbinding = "ASSET_SERVICE"\nservice = "dogehub-pr40-stage-assets"\n')
        (dest/'manifest.json').write_text(json.dumps({'source_commit':PIN,'source_tree':subprocess.check_output(['git','rev-parse',PIN+'^{tree}'],cwd=REPO,text=True).strip(),'origins':origins,'runtime_files_sha256':manifest,'companion_sha256':sha(worker.encode()),'relay_sha256':sha(relay.encode()),'relay_worker_sha256':sha(relay_worker.encode()),'asset_worker_sha256':sha(template.encode()),'note':'Staging transformations change bytes. This manifest is not a signature or a deployment approval.'},sort_keys=True,indent=2)+'\n')
        print('Built staging draft:',len(assets),'runtime files; source',PIN)

if __name__=='__main__':
    if len(sys.argv)!=3: raise SystemExit('usage: build-private-stage.py CONFIG.json NONEXISTENT_OUTPUT_DIR')
    try: build(json.loads(pathlib.Path(sys.argv[1]).read_text()),pathlib.Path(sys.argv[2]).resolve())
    except (ValueError, OSError, subprocess.CalledProcessError) as e: raise SystemExit(str(e))
