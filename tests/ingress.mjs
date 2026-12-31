import assert from 'node:assert/strict';
const member = process.env.MEMBER === 'yes';
const headers = {'x-ingress-path':'/api/hassio_ingress/test','x-remote-user-id':'a'.repeat(32),
  'x-remote-user-groups':'system-admin',origin:'https://ha.example'};
async function request(extra) {
  return fetch('http://home:8099/',{headers:{...headers,...extra},redirect:'manual'});
}
for (const bad of [{'x-remote-user-groups':''},{'x-remote-user-id':'c'.repeat(32)},
  {'x-ingress-path':'/other'},{origin:'https://other.example'}])
  assert.equal((await request(bad)).status,403);
const landing = await request({'sec-fetch-dest':'iframe'});
assert.equal(landing.status,302);
assert.equal(landing.headers.get('location'),headers['x-ingress-path']+'/ui/');
const entry = await request({});
assert.equal(entry.status,302);
assert.equal(entry.headers.get('location'),headers['x-ingress-path']+'/ui/');
const ui = await fetch('http://home:8099/ui/',{headers});
assert.equal(ui.status,200);
assert.equal(ui.headers.get('x-frame-options'),'SAMEORIGIN');
const policy = ui.headers.get('content-security-policy');
assert.match(policy,/frame-ancestors 'self';/);
assert.match(policy,/script-src 'self' 'sha256-/);
assert.match(policy,/object-src 'none';/);
assert.equal(ui.headers.get('x-content-type-options'),'nosniff');
assert.match(await ui.text(),/openclaw/i);
console.log('Ingress owner, unknown user, group, origin, path and UI checks passed');

// Exercise the actual OpenClaw handshake behind the proxy, without a shared secret.
import WebSocket from 'ws';
if (member) {
  headers['x-remote-user-id']='b'.repeat(32);
  headers['x-remote-user-groups']='system-users';
}
const bootstrap = await fetch('http://home:8099/ui/control-ui-config.json',{headers});
assert.equal(bootstrap.status,200);
const {serverBuildId,serverVersion,basePath} = await bootstrap.json();
assert.ok(serverBuildId);
assert.equal(basePath,headers['x-ingress-path']+'/ui');
const ws = new WebSocket('ws://home:8099/ui',{headers});
const deadline = setTimeout(()=>{throw Error('Gateway handshake timed out')},30000);
let authenticated = false;
ws.on('message',async raw=>{
  const msg = JSON.parse(raw);
  if (msg.event==='connect.challenge') {
    ws.send(JSON.stringify({type:'req',id:'login',method:'connect',params:{
      minProtocol:4,maxProtocol:4,client:{id:'openclaw-control-ui',version:serverVersion,buildId:serverBuildId,platform:'linux',mode:'webchat'},
      role:'operator',scopes:['operator.admin','operator.sessions.read','operator.sessions.write'],caps:[]
    }}));
  }
  if (msg.id==='login') {
    assert.ok(msg.ok,msg.error?.message);
    assert.equal(msg.payload.type,'hello-ok');
    ws.send(JSON.stringify({type:'req',id:'list',method:'users.list',params:{}}));
  }
  if (msg.id==='list' && member) {
    assert.equal(msg.ok,false);
    ws.send(JSON.stringify({type:'req',id:'agents',method:'agents.list',params:{}}));
  }
  if (msg.id==='agents') {
    assert.ok(msg.ok,msg.error?.message);
    assert.deepEqual(msg.payload.agents.map(a=>a.id),['guest']);
    authenticated=true;
    ws.close();
  }
  if (msg.id==='list' && !member) {
    assert.ok(msg.ok,msg.error?.message);
    assert.ok(JSON.stringify(msg.payload).includes('ha-'+'a'.repeat(32)+'@home.invalid'));
    ws.send(JSON.stringify({type:'req',id:'setup',method:'device.pair.setupCode',params:{publicUrl:'wss://devices.example',bootstrapProfile:'limited'}}));
  }
  if (msg.id==='setup') {
    assert.ok(msg.ok,msg.error?.message);
    assert.equal(msg.payload.access,'limited');
    const {bootstrapToken} = JSON.parse(Buffer.from(msg.payload.setupCode,'base64url'));
    await checkDevices(bootstrapToken);
    authenticated=true;
    ws.close();
  }
});
ws.on('close',()=>{
  clearTimeout(deadline);
  assert.ok(authenticated);
  console.log(member ? 'Member restricted to Guest' : 'Verified owner profile');
});

import {readFileSync} from 'node:fs';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
async function checkDevices(bootstrapToken) {
  const url = 'http://home:18791/';
  assert.equal((await fetch(url)).status,426);
  for (const path of ['healthz','control-ui-config.json','v1/responses','?token=test'])
    assert.equal((await fetch(url+path)).status,404);
  const metadata = await (await fetch(url+'.well-known/ha-assist-client.json')).json();
  assert.deepEqual(metadata.redirect_uris,['https://devices.example/oauth/mcp/callback']);
  assert.equal((await fetch(url+'oauth/mcp/callback')).status,400);
  const {publicKey,privateKey} = generateKeyPairSync('ed25519');
  const key = publicKey.export({type:'spki',format:'der'}).subarray(-32);
  const id = createHash('sha256').update(key).digest('hex');
  const connect = (auth,extra={},role='node',scopes=[])=>new Promise((resolve,reject)=>{
    const socket = new WebSocket('wss://localhost:8443/',{headers:extra,ca:readFileSync('/phone.crt')});
    socket.on('error',reject);
    socket.on('close',()=>reject(Error('Device connection closed before login')));
    socket.on('message',raw=>{
      const msg = JSON.parse(raw);
      if (msg.event==='connect.challenge') {
        const {nonce,ts:signedAt} = msg.payload;
        const token = auth.bootstrapToken ?? auth.deviceToken ?? '';
        const client = {id:'openclaw-android',version:serverVersion,platform:'android',deviceFamily:'Android',mode:role==='node'?'node':'ui'};
        const data = ['v3',id,client.id,client.mode,role,scopes.join(','),signedAt,token,nonce,'android','android'].join('|');
        const signature = sign(null,Buffer.from(data),privateKey).toString('base64url');
        socket.send(JSON.stringify({type:'req',id:'node',method:'connect',params:{
          minProtocol:4,maxProtocol:4,client,role,scopes,caps:[],auth,device:{id,publicKey:key.toString('base64url'),nonce,signedAt,signature}
        }}));
      }
      if (msg.id==='node') { resolve(msg); socket.close(); }
    });
  });
  for (const origin of ['https://ha.example','https://other.example','https://devices.example.evil.test','https://devices.example:8443','null'])
    await assert.rejects(connect({}, {origin}),/Unexpected server response: 403/);
  const spoof = await connect({}, {origin:'https://devices.example:443','x-forwarded-user':'ha-'+'a'.repeat(32)+'@home.invalid',
    'x-openclaw-scopes':'operator.admin','x-forwarded-for':'127.0.0.1','x-remote-user-id':'a'.repeat(32)});
  assert.equal(spoof.ok,false);
  // Node admission may still be warming up when the UI becomes ready.
  let first;
  for (let attempt=0; attempt<10; attempt++) {
    first = await connect({bootstrapToken});
    if (first.error?.message !== 'gateway starting; retry shortly') break;
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  assert.ok(first.ok,first.error?.message);
  const {deviceToken,role} = first.payload.auth;
  assert.equal(role,'node');
  assert.ok(deviceToken);
  const again = await connect({deviceToken}, {origin:'https://devices.example:443'});
  assert.ok(again.ok,again.error?.message);
  assert.equal(again.payload.auth.role,'node');
  const operator = first.payload.auth.deviceTokens?.find(t=>t.role==='operator');
  assert.ok(operator);
  assert.ok(!operator.scopes.includes('operator.admin'));
  const chat = await connect({deviceToken:operator.deviceToken ?? operator.token},{origin:'https://devices.example'},'operator',operator.scopes);
  assert.ok(chat.ok,chat.error?.message);
  assert.ok(!chat.payload.auth.scopes.includes('operator.admin'));
  console.log('Verified originless pairing, Windows-style Origin node reconnect, limited operator and spoof rejection over TLS');
}
