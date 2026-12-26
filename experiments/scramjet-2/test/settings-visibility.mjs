// Exercise the actual bundled advanced-settings factory, exporting it only in
// this in-memory test response. Production exports are unchanged.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
const root=new URL('../../../',import.meta.url).pathname;
const source=await readFile(new URL('../../../chunks/fcuaFGHF.js',import.meta.url),'utf8');
const testSource=source.replace('export{_e as default};','export{_e as default,U as __testAdvancedConfig,R as __testPrivacyConfig};');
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
    const {__testAdvancedConfig:config,__testPrivacyConfig:privacy}=await import('/chunks/fcuaFGHF.test.js');
    function build(server) {
      const writes=[];
      const options={wServer:server};
      const controls=Object.values(config({options,updateOption(value){writes.push(value);}}));
      return {options,controls,writes,field:controls.find(item=>item.name==='Wisp Config')};
    }
    const fresh=build('wss://rook.hciledcloud.com/sync/');
    const missing=build(undefined);
    const custom=build('wss://fixture.invalid/');
    custom.field.action('  wss://other.invalid/sync/  ');
    custom.field.action('');
    const hidden=Object.values(privacy({options:{},updateOption(){},openPanic(){}})).some(x=>x.name==='Launch cloaking');
    window.__COSMIC_ALLOW_AUTO_CLOAK__=true;
    const cloakWrites=[];const cloak=Object.values(privacy({options:{},updateOption:v=>cloakWrites.push(v),openPanic(){}})).find(x=>x.name==='Launch cloaking');
    cloak.action(cloak.config[2].value);
    return {hidden,cloak:{type:cloak.type,options:cloak.config.map(x=>x.option),defaultValue:cloak.value,writes:cloakWrites},names:custom.controls.map(item=>item.name),defaultValue:fresh.field.value,
      missingValue:missing.field.value,customValue:custom.field.value,
      savedServer:custom.options.wServer,writes:custom.writes,description:custom.field.desc};
  });
  assert.equal(result.hidden,false);
  assert.deepEqual(result.cloak,{type:'select',options:['No cloak','About:blank cloaking','Blob cloaking'],defaultValue:{cosmicCloakMode:'none'},writes:[{cosmicCloakMode:'blob',aboutBlankAutoOpen:false,aboutBlank:false}]});
  assert.deepEqual(result.names,['Confirm Leave','Wisp Config','Disable Ads','Export Settings','Import Settings','Reset Instance']);
  assert.equal(result.defaultValue,'');
  assert.equal(result.missingValue,'');
  assert.equal(result.customValue,'wss://fixture.invalid/');
  assert.equal(result.savedServer,'wss://fixture.invalid/');
  assert.deepEqual(result.writes,[{wServer:'wss://other.invalid/sync/'},{wServer:'wss://rook.hciledcloud.com/sync/'}]);
  assert.match(result.description,/blank.*default Rook/);
  console.log('PASS: blank default, visible custom server, preserved settings, and clearing back to Rook.');
} finally {await browser.close();await server.close();}
