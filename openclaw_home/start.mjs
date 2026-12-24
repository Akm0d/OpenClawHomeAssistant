import { spawn } from 'node:child_process';
import { accessSync, chmodSync, constants, lstatSync, chownSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const json = path => JSON.parse(readFileSync(path, 'utf8'));
const memberScopes = ['operator.sessions.read', 'operator.sessions.write'];
const principal = id => 'ha-' + id + '@home.invalid';

export function prepare(options, prefix, config, template) {
  const {owner_id: owner, member_ids: members, ha_origin: origin} = options;
  if (!Array.isArray(members) || ![owner, ...members].every(id =>
      typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)) ||
      new Set([owner, ...members]).size !== members.length + 1)
    throw Error('Configure a unique owner and optional member IDs in Home Assistant');
  if (!/^https:\/\/[a-zA-Z0-9.-]+(:[0-9]+)?$/.test(origin) || new URL(origin).origin !== origin)
    throw Error('Set ha_origin to the exact HTTPS origin without a trailing slash');
  if (!/^\/api\/hassio_ingress\/[A-Za-z0-9_-]+={0,2}$/.test(prefix))
    throw Error('Supervisor did not return a valid ingress entry');

  const gateway = config.gateway ??= {};
  const roles = gateway.roles ??= {};
  const definitions = roles.definitions ??= {};
  definitions.guest ??= {sessions:{others:'none'}, agents:['guest'], scopes:memberScopes};
  definitions.manager ??= {agents:'*',sessions:{others:'write'}, scopes:['operator.admin']};
  const guest = definitions.guest;
  if (members.length && (roles.default !== 'guest' || guest.sessions?.others !== 'none' ||
      guest.agents?.length !== 1 || guest.agents[0] !== 'guest' ||
      !Array.isArray(guest.scopes) || guest.scopes.some(s => !memberScopes.includes(s))))
    throw Error('Assign the owner role and enable the restricted guest default before enrolling members');
  const agents = config.agents ??= {};
  agents.entries ??= {};
  const shared = agents.entries.guest ??= {name:'Guest'};
  shared.tools = {deny:['*']};
  shared.skills = [];
  config.session = {...config.session, dmScope:'per-account-channel-peer'};

  const identityScopes = Object.fromEntries(members.map(id => [principal(id),memberScopes]));
  identityScopes[principal(owner)] = ['operator.admin'];
  Object.assign(gateway, {
    mode:'local', bind:'loopback', port:18789, trustedProxies:['127.0.0.1'],
    auth:{mode:'trusted-proxy', allowTailscale:false, identityScopes, trustedProxy:{
      userHeader:'x-forwarded-user', allowLoopback:true, allowUsers:Object.keys(identityScopes),
      deviceAutoApprove:{enabled:true, scopes:memberScopes}
    }},
    controlUi:{enabled:true, basePath:prefix, allowedOrigins:[origin]},
    terminal:{enabled:false}
  });

  const users = [owner + ':1 ' + principal(owner) + ';'];
  for (const id of members)
    for (const admin of [0,1]) users.push(id + ':' + admin + ' ' + principal(id) + ';');
  const nginx = template.replace('@USERS@',users.join('\n    ')).replace('@OWNER@',principal(owner))
    .replaceAll('@ORIGIN@',origin).replaceAll('@PREFIX@',prefix).replace('@HOST@',new URL(origin).host);
  return {config, nginx};
}

// Run before either service starts. Never recursively chown a persisted workspace.
export function prepareStorage(home, uid=1000, gid=1000) {
  const dir = home + '/.openclaw';
  const state = dir + '/state';
  for (const path of [home, dir, state]) {
    const entry = lstatSync(path,{throwIfNoEntry:false});
    if (!entry) mkdirSync(path,{mode:0o700});
    else if (!entry.isDirectory()) throw Error('Expected a real directory at ' + path);
    chownSync(path,uid,gid);
    chmodSync(path,0o700);
  }
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const path = state + '/openclaw.sqlite' + suffix;
    const entry = lstatSync(path,{throwIfNoEntry:false});
    if (!entry) continue;
    if (!entry.isFile() || entry.nlink !== 1) throw Error('Unsafe database path ' + path);
    chownSync(path,uid,gid);
    chmodSync(path,0o600);
  }
  return dir;
}

async function main() {
  const options = json('/data/options.json');
  const response = await fetch('http://supervisor/addons/self/info', {
    headers:{Authorization:'Bearer ' + process.env.SUPERVISOR_TOKEN},
    redirect:'error', signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('Supervisor self-info failed: ' + response.status);
  const {data} = await response.json();
  process.umask(0o077);
  const dir = prepareStorage('/data/home');
  const file = dir + '/openclaw.json';
  const current = lstatSync(file,{throwIfNoEntry:false});
  if (current && !current.isFile()) throw Error('Expected a regular OpenClaw config');
  const input = current ? json(file) : {};
  const {config, nginx} = prepare(options, data.ingress_entry, input,
    readFileSync(new URL('./ingress.conf', import.meta.url),'utf8'));
  const env = {HOME:'/data/home', PATH:process.env.PATH, NODE_ENV:'production'};
  // Neither child inherits the Supervisor credential.
  mkdirSync('/tmp/ha-nginx',{recursive:true});
  chownSync('/tmp/ha-nginx',33,33);
  writeFileSync("/tmp/ha-nginx/nginx.conf",nginx);
  chownSync("/tmp/ha-nginx/nginx.conf",33,33);
  process.setgroups([]);
  const proxy = spawn('/usr/sbin/nginx',['-c','/tmp/ha-nginx/nginx.conf'],{
    uid:33,gid:33,env,stdio:'inherit'
  });
  process.setgid(1000);
  process.setuid(1000);
  const state = dir + '/state';
  accessSync(state,constants.R_OK | constants.W_OK | constants.X_OK);
  const db = state + '/openclaw.sqlite';
  if (lstatSync(db,{throwIfNoEntry:false})) accessSync(db,constants.R_OK | constants.W_OK);
  const tmp = file + '.' + process.pid;
  writeFileSync(tmp,JSON.stringify(config,null,2)+'\n',{flag:'wx'});
  renameSync(tmp,file);
  const app = spawn(process.execPath,['/app/docker-entrypoint.mjs','node','/app/openclaw.mjs','gateway'],
    {env,stdio:'inherit'});
  // tini terminates the container when its main child exits. The two
  // unprivileged services cannot signal each other across UID boundaries.
  for (const child of [proxy,app]) child.once('exit',code=>process.exit(code ?? 1));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(error=>{
  console.error(error instanceof SyntaxError ? 'Invalid JSON configuration' : error.message);
  process.exit(1);
});
