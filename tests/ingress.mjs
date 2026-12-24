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
const page = await landing.text();
assert.match(page,/Open OpenClaw/);
assert.ok(page.includes(headers['x-ingress-path'] + '/home-icon.png'));
const icon = await fetch('http://home:8099/home-icon.png',{headers});
assert.equal(icon.status,200);
assert.equal(icon.headers.get('content-type'),'image/png');
const ui = await request({});
assert.equal(ui.status,200);
assert.match(await ui.text(),/openclaw/i);
console.log('Ingress owner, unknown user, group, origin, path and UI checks passed');

// Exercise the actual OpenClaw handshake behind the proxy, without a shared secret.
import WebSocket from 'ws';
if (member) {
  headers['x-remote-user-id']='b'.repeat(32);
  headers['x-remote-user-groups']='system-users';
}
const bootstrap = await fetch('http://home:8099/control-ui-config.json',{headers});
assert.equal(bootstrap.status,200);
const {serverBuildId,serverVersion,basePath} = await bootstrap.json();
assert.ok(serverBuildId);
assert.equal(basePath,headers['x-ingress-path']);
const ws = new WebSocket('ws://home:8099/',{headers});
const deadline = setTimeout(()=>{throw Error('Gateway handshake timed out')},15000);
let authenticated = false;
ws.on('message',raw=>{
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
    authenticated=true;
    ws.close();
  }
});
ws.on('close',()=>{
  clearTimeout(deadline);
  assert.ok(authenticated);
  console.log(member ? 'Member restricted to Guest' : 'Verified owner profile');
});
