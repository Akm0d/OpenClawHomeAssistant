import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare} from '../openclaw_home/start.mjs';
import {readFileSync} from 'node:fs';
const template = readFileSync(new URL('../openclaw_home/ingress.conf',import.meta.url),'utf8');
const owner = 'a'.repeat(32), member = 'b'.repeat(32);
const options = {owner_id:owner, member_ids:[], ha_origin:'https://ha.example'};
const prefix = '/api/hassio_ingress/test';
const generate = (opts={},input={},path=prefix) => prepare({...options,...opts},path,input,template);
test('bootstrap admits only one HA administrator',()=>{
  const {config,nginx} = generate();
  assert.ok(nginx.includes(owner+':1 '));
  assert.ok(!nginx.includes(owner+':0 '));
  assert.ok(!nginx.includes('@PREFIX@'));
  assert.equal(config.gateway.terminal.enabled,false);
  assert.deepEqual(config.agents.entries.guest.tools.deny,['*']);
  assert.equal(config.gateway.auth.trustedProxy.allowUsers.length,1);
});
test('reject ambiguous input and unsafe enrollment',()=>{
  for(const bad of [{owner_id:''},{member_ids:[owner]},{member_ids:[member]},
    {ha_origin:'https://ha.example/path'},{ha_origin:'https://x;'}])
    assert.throws(()=>generate(bad));
  assert.throws(()=>generate({}, {}, '/bad'));
  const {config} = generate();
  config.gateway.roles.default = 'guest';
  config.gateway.roles.definitions.guest.sessions.others = 'view';
  assert.throws(()=>generate({member_ids:[member]},config));
});
test('members have separate principals, unrelated state survives removal',()=>{
  const {config} = generate();
  config.gateway.roles.default = 'guest';
  config.agents.entries.private = {name:'Private'};
  const next = generate({member_ids:[member]},config);
  assert.deepEqual(next.config.gateway.auth.identityScopes['ha-'+member+'@home.invalid'],
    ['operator.sessions.read','operator.sessions.write']);
  const removed = generate({},next.config);
  assert.equal(removed.config.agents.entries.private.name,'Private');
  assert.ok(!JSON.stringify(removed).includes(member));
});

import {prepareStorage, verifyStorage} from '../openclaw_home/start.mjs';
import {chmodSync, mkdtempSync, rmSync, statSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';

test('private state survives restart with restrictive directory and file modes', t=>{
  const root = mkdtempSync(tmpdir() + '/home-test-');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const init = ()=>prepareStorage(root+'/home',process.getuid(),process.getgid());
  const state = init()+'/state';
  const db = state+'/openclaw.sqlite';
  writeFileSync(db,'preserve');
  chmodSync(db,0);
  chmodSync(state,0);
  init();
  assert.equal(statSync(state).mode & 0o777,0o700);
  assert.equal(statSync(db).mode & 0o777,0o600);
  assert.equal(readFileSync(db,'utf8'),'preserve');
  symlinkSync(db,db+'-wal');
  assert.throws(init,/Unsafe database/);
  symlinkSync(state,root+'/linked');
  assert.throws(()=>prepareStorage(root+'/linked'),/real directory/);
});

test('client credential store and lock survive restricted permissions and restart', t=>{
  const home = mkdtempSync(tmpdir() + '/client-test-');
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const init = ()=>prepareStorage(home,process.getuid(),process.getgid());
  const client = init()+'/client';
  const locks = client+'/tmp/openclaw-'+process.getuid();
  const db = client+'/credentials.sqlite';
  const files = [db,db+'-wal',db+'-shm',db+'-journal',locks+'/state.f32d91b2437d2662.lock'];
  for (const file of files) writeFileSync(file,'preserve',{mode:0});
  for (const path of [locks,client+'/tmp',client]) chmodSync(path,0);
  assert.throws(()=>verifyStorage(home),{code:'EACCES'});
  init();
  verifyStorage(home);
  init();
  for (const path of [client,client+'/tmp',locks])
    assert.equal(statSync(path).mode & 0o777,0o700);
  for (const file of files) {
    assert.equal(statSync(file).mode & 0o777,0o600);
    assert.equal(readFileSync(file,'utf8'),'preserve');
  }
  symlinkSync(db,locks+'/state.abcdef.lock');
  assert.throws(init,/Unsafe database/);
  rmSync(locks,{recursive:true});
  symlinkSync(home,locks);
  assert.throws(init,/real directory/);
});

test('only a mapped device port enables the separate listener',()=>{
  for (const port of [undefined,null,0,'',false,'bad',65536,18789,'443']) {
    const {nginx,config} = prepare(options,prefix,{},template,{'18790/tcp':port});
    assert.equal(nginx.includes('include /opt/home/devices.conf;'),port===18789 || port==='443');
    assert.equal(config.gateway.bind,'loopback');
    assert.equal(config.gateway.auth.mode,'trusted-proxy');
  }
  assert.ok(!generate().nginx.includes('devices.conf'));
});
