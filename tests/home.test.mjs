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
    const {nginx,config} = prepare(options,prefix,{},template,{'18791/tcp':port});
    assert.equal(nginx.includes('listen 18791;'),port===18789 || port==='443');
    assert.equal(config.gateway.bind,'loopback');
    assert.equal(config.gateway.auth.mode,'trusted-proxy');
  }
  assert.ok(!generate().nginx.includes('devices.conf'));
  const mapped = prepare(options,prefix,{},template,{'18791/tcp':18791});
  assert.ok(mapped.nginx.includes('listen 18791;'));
  assert.ok(!mapped.nginx.includes('listen 18790;'));
});

test('native origins are optional, exact, separate from HA, and safe for nginx interpolation',()=>{
  const run = value => prepare(options,prefix,{gateway:{publicOrigin:value}},template,{'18791/tcp':18791}).nginx;
  const mapping = nginx => nginx.match(/map \$http_origin \$device_origin_allowed \{[\s\S]*?\}/)?.[0];
  const denied = mapping(run(undefined));
  assert.ok(denied.includes('default 0;'));
  assert.ok(denied.includes('"" 1;'));
  for (const invalid of ['http://devices.example','https://ha.example','https://devices.example/path',
    'https://devices.example:99999','https://devices.example;','https://devices.example:443',
    'https://devices.example\n" evil 1;',null])
    assert.equal(mapping(run(invalid)),denied);
  const custom = mapping(run('https://devices.example:10000'));
  assert.ok(custom.includes('"https://devices.example:10000" 1;'));
  assert.ok(!custom.includes('"https://devices.example" 1;'));
  const standard = mapping(run('https://devices.example'));
  assert.ok(standard.includes('"https://devices.example" 1;'));
  assert.ok(standard.includes('"https://devices.example:443" 1;'));
  assert.ok(run('https://devices.example').includes('if ($device_origin_allowed = 0) { return 403; }'));
  assert.ok(!run('https://devices.example').includes('@DEVICE_ORIGINS@'));
});

test('household controls use requester OAuth exclusively and fail closed without a listener',()=>{
  const {config}=generate();
  const service=config.mcp.servers.ha_household_assist;
  assert.equal(service.enabled,false);
  assert.equal(service.url,options.ha_origin+'/api/mcp/assist');
  service.enabled=true;
  config.gateway.publicOrigin='https://devices.example:8443';
  const run=()=>prepare(options,prefix,config,template,{'18791/tcp':18789});
  const {nginx}=run();
  assert.ok(nginx.includes('https://devices.example:8443/oauth/mcp/callback'));
  assert.equal(config.mcp.servers.ha_household_assist.oauth.identity,'per-requester');
  assert.equal(generate({},config).config.mcp.servers.ha_household_assist.enabled,false);
  config.mcp.servers.ha_household_assist.oauth.identity='shared';
  assert.throws(run,/conflicting/);
});

import {installPackages} from '../openclaw_home/start.mjs';

test('additional packages are optional, deduplicated and installed only when missing',()=>{
  const calls = [];
  const run = (file,args,options) => {
    calls.push({file,args,options});
    if (file.endsWith('dpkg-query')) return args.at(-1)==='gh'
      ? {status:0,stdout:'installed'} : {status:1,stdout:''};
    return {status:0};
  };
  assert.equal(installPackages(undefined,run),true);
  assert.equal(installPackages([],run),true);
  assert.equal(calls.length,0);
  assert.equal(installPackages(['gh','gh'],run),true);
  assert.equal(calls.length,1);
  calls.length=0;
  assert.equal(installPackages(['gh','ripgrep','ripgrep','jq'],run),true);
  assert.equal(calls.length,5);
  assert.equal(calls[3].args.at(-1),'update');
  assert.deepEqual(calls[4].args.slice(-3),['--','ripgrep','jq']);
  for (const call of calls) {
    assert.equal(call.options.env.SUPERVISOR_TOKEN,undefined);
    assert.equal(call.options.env.DEBIAN_FRONTEND,'noninteractive');
  }
});

test('package arguments cannot specify commands, flags, URLs or removal requests',()=>{
  for (const value of [null,'jq',[null],[''],['--help'],['jq-'],['jq=1'],
    ['jq;id'],['https://example.org/pkg.deb'],['../pkg'],['jq curl']])
    assert.throws(()=>installPackages(value,()=>assert.fail('must not run')),/package names/);
});

test('failed package installation does not stop OpenClaw',()=>{
  for (const stage of ['update','install']) {
    const result = installPackages(['ripgrep'],(file,args) => {
      if (file.endsWith('dpkg-query')) return {status:1};
      return {status:args.includes(stage) ? 100 : 0};
    });
    assert.equal(result,false);
  }
});
