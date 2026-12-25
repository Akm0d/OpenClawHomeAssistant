import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {createHash,X509Certificate} from 'node:crypto';
// Trust only this run's temporary key, including for service worker scripts.
const cert = new X509Certificate(readFileSync(process.env.RUNNER_TEMP+'/phone.crt'));
const pin = createHash('sha256').update(cert.publicKey.export({format:'der',type:'spki'})).digest('base64');
const browser = await chromium.launch({
  channel:'chrome',
  args:['--host-resolver-rules=MAP ha.example 172.30.32.2','--no-proxy-server','--ignore-certificate-errors-spki-list='+pin]
});
try {
  const context = await browser.newContext();
  await context.route('**/*',route => new URL(route.request().url()).hostname === 'ha.example'
    ? route.continue() : route.abort());
  await context.addInitScript(()=>{
    window.addEventListener('openclaw-control-ui-rendered',()=>window.testRendered=true);
  });
  let connected=false;
  context.on('page',page=>{
    page.on('pageerror',e=>console.error('UI exception',e.message.slice(0,240)));
    page.on('console',msg=>{if(msg.type()==='error') console.error(msg.text().slice(0,240));});
    page.on('response',res=>{if(res.status()>=400) console.error(res.status(),new URL(res.url()).pathname);});
    page.on('websocket',socket=>{
      console.log('Socket path',new URL(socket.url()).pathname);
      socket.on('framereceived',({payload})=>{
        if(typeof payload!=='string' || !payload.startsWith('{')) return;
        const msg=JSON.parse(payload);
        if(msg.payload?.type==='hello-ok') connected=true;
        if(msg.ok===false) console.log('Gateway error',msg.error?.code);
      });
    });
  });
  const home = await context.newPage();
  await home.goto('https://ha.example/');
  const opened = context.waitForEvent('page');
  await home.frameLocator('iframe').getByText('Open OpenClaw').click();
  const ui = await opened;
  await ui.waitForFunction(()=>window.testRendered===true,null,{timeout:30000});
  console.log('Control UI rendered');
  for(let i=0;i<60 && !connected;i++) await ui.waitForTimeout(250);
  if(!connected) throw Error('Browser gateway handshake did not finish');
  console.log('Browser signed in through the ingress path');
} finally {
  await browser.close();
}
