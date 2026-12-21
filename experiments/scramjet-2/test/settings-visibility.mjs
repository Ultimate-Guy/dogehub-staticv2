// Exercise the actual bundled advanced-settings factory, exporting it only in
// this in-memory test response. Production exports are unchanged.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
const root=new URL('../../../',import.meta.url).pathname;
const source=await readFile(new URL('../../../chunks/fcuaFGHF.js',import.meta.url),'utf8');
const testSource=source.replace('export{_e as default};','export{_e as default,U as __testAdvancedConfig};');
assert.notEqual(testSource,source,'test-only factory export must match');
const server=await createServer({
  root, cacheDir:new URL('../node_modules/.vite-settings-test',import.meta.url).pathname,
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'fixture',configureServer(vite){
    vite.middlewares.use((req,res,next)=>{
      if(req.url!=='/test-setup') return next();
      res.writeHead(200,{'content-type':'text/html'});
      res.end('<!doctype html><div id="root"></div>');
    });
  }}]
});
await server.listen();
const base=`http://127.0.0.1:${server.httpServer.address().port}`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
try {
  const page=await browser.newPage();
  await page.route('**/chunks/fcuaFGHF.test.js',route=>route.fulfill({contentType:'text/javascript',body:testSource}));
  await page.goto(base+'/test-setup');
  const result=await page.evaluate(async()=>{
    const {__testAdvancedConfig:config}=await import('/chunks/fcuaFGHF.test.js');
    const options={wServer:'wss://fixture.invalid/'};
    let writes=0;
    const controls=Object.values(config({options,updateOption(){writes++;}})).map(item=>item.name);
    return {controls,savedServer:options.wServer,writes};
  });
  assert.deepEqual(result.controls,['Confirm Leave','Disable Ads','Export Settings','Import Settings','Reset Instance']);
  assert.equal(result.savedServer,'wss://fixture.invalid/');
  assert.equal(result.writes,0);
  console.log('PASS: Wisp Config is absent; other controls and the saved server remain unchanged.');
} finally {await browser.close();await server.close();}
