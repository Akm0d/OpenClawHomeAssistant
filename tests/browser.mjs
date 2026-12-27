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
  const ui = await home.locator('iframe').elementHandle().then(handle=>handle.contentFrame());
  if (!ui || new URL(ui.url()).pathname !== '/api/hassio_ingress/test/ui/')
    throw Error('HA panel did not reach the nested Control UI');
  await ui.waitForFunction(()=>window.testRendered===true,null,{timeout:30000});
  console.log('Control UI rendered');
  for(let i=0;i<60 && !connected;i++) await home.waitForTimeout(250);
  if(!connected) throw Error('Browser gateway handshake did not finish');
  if (context.pages().length !== 1 || home.url() !== 'https://ha.example/')
    throw Error('Control UI escaped the Home Assistant panel');
  console.log('Browser signed in inside the HA iframe without opening a tab');
  // Reopen the sidebar with the upstream worker already installed.
  await ui.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.includes('/ui/sw.js'),null,{timeout:30000});
  await context.addCookies([{name:'outage',value:'1',url:home.url()}]);
  const entry = '/api/hassio_ingress/test/';
  const failed = home.waitForResponse(r=>r.request().isNavigationRequest() &&
    new URL(r.url()).pathname === entry+'ui/');
  await home.locator('iframe').evaluate((el,path)=>{el.src=path;},entry);
  const response = await failed;
  if (response.status()!==502 || response.fromServiceWorker() ||
      await response.text()!=='Test gateway unavailable')
    throw Error('Offline fallback masked a live gateway error');
  console.log('Gateway 502 visible with installed worker');
  await context.clearCookies({name:'outage'});
  connected=false;
  await home.reload();
  const recovered=home.frames().find(frame=>frame.parentFrame()===home.mainFrame());
  await recovered.waitForFunction(()=>window.testRendered===true,null,{timeout:30000});
  for(let i=0;i<60 && !connected;i++) await home.waitForTimeout(250);
  if(!connected || context.pages().length!==1) throw Error('Panel failed to reconnect after outage');
  console.log('Browser signed in again after gateway recovery');
} finally {
  await browser.close();
}
