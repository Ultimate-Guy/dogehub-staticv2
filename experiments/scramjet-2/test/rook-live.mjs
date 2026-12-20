// Explicit, non-deploying 2.1.0 smoke test with real Rook and a public page.
// No Cosmic sign-in or production profile is used. Never log the netlog.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const root=new URL('../',import.meta.url).pathname;
const temp=await mkdtemp(join(tmpdir(),'sj2-rook-'));
const log=join(temp,'netlog.json');
const rook='wss://rook.hciledcloud.com/sync/';
const target='https://www.iana.org/domains/reserved';
let vite,browser,rendered=false,navErrors=[],pageErrors=[],testError;
try {
  vite=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0}});
  await vite.listen();
  const address=`http://127.0.0.1:${vite.httpServer.address().port}`;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true,args:['--no-sandbox',`--log-net-log=${log}`]});
  const page=await browser.newPage();
  page.on('pageerror',error=>pageErrors.push(error.name));
  page.on('response',response=>{
    if(response.url().startsWith(address+'/~/sj/') && response.request().isNavigationRequest() && response.status()>=500) navErrors.push(response.status());
  });
  await page.goto(address);
  await page.fill('#wisp',rook);
  await page.fill('#target',target);
  await page.click('button');
  const deadline=Date.now()+45000;
  while(Date.now()<deadline && !rendered){
    for(const frame of page.frames()){
      if(!frame.url().startsWith(address+'/~/sj/')) continue;
      try{
        rendered=await frame.getByRole('heading',{name:'IANA-managed Reserved Domains',exact:true}).isVisible() &&
          await frame.getByText(/example\.com/i).first().isVisible();
      }catch{ /* frame may navigate */ }
    }
    if(!rendered) await page.waitForTimeout(200);
  }
  assert.ok(rendered,'expected real page content did not render');
  assert.deepEqual(navErrors,[],'navigation returned a server error');
  assert.deepEqual(pageErrors,[],'uncaught page errors');
} catch(error) { testError=error;
} finally {
  await browser?.close();
  await vite?.close();
}
try {
  if (testError) throw testError;
  const {constants,events}=JSON.parse(await readFile(log,'utf8'));
  const types=constants.logEventTypes;
  const socketIds=new Set(events.filter(e=>e.type===types.URL_REQUEST_START_JOB&&e.params?.url===rook).map(e=>e.source.id));
  const count=type=>events.filter(e=>socketIds.has(e.source.id)&&e.type===type&&[1,2].includes(e.params?.opcode)&&e.params.payload_length>0).length;
  const sent=count(types.WEBSOCKET_SENT_FRAME_HEADER),received=count(types.WEBSOCKET_RECV_FRAME_HEADER);
  assert.ok(socketIds.size && sent && received,'expected bidirectional real Wisp traffic');
  console.log(`PASS: 2.1.0 experiment rendered public content via real Wisp; sockets=${socketIds.size}, sent=${sent}, received=${received}. No Cosmic sign-in or production integration was tested.`);
} finally { await rm(temp,{recursive:true,force:true}); }
