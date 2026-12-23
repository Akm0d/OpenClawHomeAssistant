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
