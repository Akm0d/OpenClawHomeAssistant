// Runs only inside the synthetic Supervisor container, with test identities.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import WebSocket from 'ws';

const owner = 'a'.repeat(32), member = 'b'.repeat(32);
const principal = id => 'ha-'+id+'@home.invalid';
const extra = 'ha-test@example.invalid';
const headers = id => ({
  origin:'https://ha.example','x-ingress-path':'/api/hassio_ingress/test',
  'x-remote-user-id':id,'x-remote-user-groups':id===owner?'system-admin':'system-users'
});
const deadline = setTimeout(()=>{throw Error('Identity checks timed out')},30000);
const configUrl = 'http://home:8099/ui/control-ui-config.json';
for (const h of [
  {...headers(owner),'x-remote-user-id':''},
  {...headers(owner),'x-remote-user-groups':'system-users'},
  {...headers('c'.repeat(32)),'x-forwarded-user':principal(owner),'x-openclaw-scopes':'operator.admin'}
]) assert.equal((await fetch(configUrl,{headers:h})).status,403);

// Each call makes a new connection without cookies or a stored device token.
async function session(id,check) {
  const h = headers(id);
  if(id===member) Object.assign(h,{'x-forwarded-user':principal(owner),'x-openclaw-scopes':'operator.admin'});
  const bootstrap = await fetch(configUrl,{headers:h});
  assert.equal(bootstrap.status,200);
  const {serverVersion,serverBuildId} = await bootstrap.json();
  const ws = new WebSocket('ws://home:8099/ui',{headers:h});
  let n=0;
  function waitFor(match) {
    return new Promise((resolve,reject)=>{
      function finish() { ws.off('message',message);ws.off('close',closed);ws.off('error',closed); }
      function closed() { finish();reject(Error('Gateway closed before response')); }
      function message(raw) {
        const msg=JSON.parse(raw);
        if(match(msg)) {finish();resolve(msg);}
      }
      ws.on('message',message);ws.on('close',closed);ws.on('error',closed);
    });
  }
  async function rpc(method,params={},denied=false) {
    const id=String(++n);
    const result=waitFor(msg=>msg.id===id);
    ws.send(JSON.stringify({type:'req',id,method,params}));
    const msg=await result;
    assert.equal(msg.ok,!denied,method+': '+(msg.error?.message??'unexpected grant'));
    return msg.payload;
  }
  try {
    await waitFor(msg=>msg.event==='connect.challenge');
    await rpc('connect',{minProtocol:4,maxProtocol:4,client:{
      id:'openclaw-control-ui',version:serverVersion,buildId:serverBuildId,platform:'linux',mode:'webchat'
    },role:'operator',scopes:['operator.admin','operator.sessions.read','operator.sessions.write'],caps:[]});
    const {profile}=await rpc('users.self');
    assert.ok(profile.id);
    assert.ok(profile.emails.includes(principal(id)));
    await check(rpc,profile);
  } finally { ws.close(); }
}

const marker='/tmp/owner-test-id';
async function verifyOwner(rpc,profile) {
  assert.equal(profile.id,readFileSync(marker,'utf8'));
  assert.ok(profile.emails.includes(extra));
  assert.equal(profile.displayName,'Synthetic owner');
  const {profiles}=await rpc('users.list');
  assert.deepEqual(profiles.filter(p=>p.emails.includes(extra)||p.emails.includes(principal(owner))).map(p=>p.id),[profile.id]);
  return profiles.find(p=>p.id===profile.id);
}
if (process.env.PHASE==='link') {
  await session(owner,async(rpc,profile)=>{
    writeFileSync(marker,profile.id);
    const {profiles}=await rpc('users.list');
    assert.ok(!profiles.some(p=>p.emails.includes(extra)));
    await rpc('users.setDisplayName',{profileId:profile.id,displayName:'Synthetic owner'});
    await rpc('users.linkEmail',{targetProfileId:profile.id,email:extra});
  });
  await session(owner,async(rpc,profile)=>{
    await verifyOwner(rpc,profile);
    console.log('Identity: fresh sign-in preserved owner ID, HA alias, extra email and display name');
    await rpc('users.setRole',{profileId:profile.id,role:'manager'});
  });
} else {
  await session(owner,async(rpc,profile)=>{
    const listed = await verifyOwner(rpc,profile);
    assert.equal(listed.effectiveRole,'manager');
    console.log('Identity: owner ID, aliases and management access survived restart');
  });
  await session(member,async(rpc,profile)=>{
    assert.notEqual(profile.id,readFileSync(marker,'utf8'));
    assert.ok(!profile.emails.includes(extra));
    await rpc('users.list',{},true);
    await rpc('users.linkEmail',{targetProfileId:profile.id,email:extra},true);
    console.log('Identity: separate member denied administration and owner alias reassignment');
  });
  await session(owner,verifyOwner);
  console.log('Identity: verified original owner after denied member operation');
}
clearTimeout(deadline);
