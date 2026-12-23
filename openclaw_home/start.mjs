import { spawn } from 'node:child_process';
import { chownSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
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
  definitions.manager ??= {sessions:{others:'write'}, scopes:['operator.admin']};
  const guest = definitions.guest;
  if (members.length && (roles.default !== 'guest' || guest.sessions?.others !== 'none' ||
      guest.agents?.length !== 1 || guest.agents[0] !== 'guest' ||
      !Array.isArray(guest.scopes) || guest.scopes.some(s => !memberScopes.includes(s))))
    throw Error('Assign the owner role and enable the restricted guest default before enrolling members');
  const agents = config.agents ??= {};
  agents.list ??= [];
  let shared = agents.list.find(a => a.id === 'guest');
  if (!shared) {
    shared = {id:'guest', name:'Guest'};
    agents.list.unshift(shared);
  }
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

async function main() {
  const options = json('/data/options.json');
  const response = await fetch('http://supervisor/addons/self/info', {
    headers:{Authorization:'Bearer ' + process.env.SUPERVISOR_TOKEN},
    redirect:'error', signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw Error('Supervisor self-info failed: ' + response.status);
  const {data} = await response.json();
  const dir = '/data/home/.openclaw';
  const file = dir + '/openclaw.json';
  const input = existsSync(file) ? json(file) : {};
  const {config, nginx} = prepare(options, data.ingress_entry, input,
    readFileSync(new URL('./ingress.conf', import.meta.url),'utf8'));
  const env = {HOME:'/data/home', PATH:process.env.PATH, NODE_ENV:'production'};
  process.umask(0o077);
  // Root only creates mount points. Neither child inherits the Supervisor credential.
  for (const [path,uid] of [['/data/home',1000],['/tmp/ha-nginx',33]]) {
    mkdirSync(path,{recursive:true});
    chownSync(path,uid,uid);
  }
  writeFileSync("/tmp/ha-nginx/nginx.conf",nginx);
  chownSync("/tmp/ha-nginx/nginx.conf",33,33);
  const proxy = spawn('/usr/sbin/nginx',['-c','/tmp/ha-nginx/nginx.conf'],{
    uid:33,gid:33,env,stdio:'inherit'
  });
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
  mkdirSync(dir,{recursive:true});
  const tmp = file + '.' + process.pid;
  writeFileSync(tmp,JSON.stringify(config,null,2)+'\n',{flag:'wx'});
  renameSync(tmp,file);
  const app = spawn(process.execPath,['/app/docker-entrypoint.mjs','node','/app/openclaw.mjs','gateway'],
    {env,stdio:'inherit'});
  for (const child of [proxy,app]) child.once('exit',code=>{
    for (const other of [proxy,app]) if (other !== child) other.kill('SIGTERM');
    process.exitCode = code ?? 1;
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(error=>{
  console.error(error instanceof SyntaxError ? 'Invalid JSON configuration' : error.message);
  process.exit(1);
});
