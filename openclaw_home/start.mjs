import { spawn, spawnSync } from 'node:child_process';
import { accessSync, chmodSync, constants, lstatSync, chownSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const json = path => JSON.parse(readFileSync(path, 'utf8'));
const memberScopes = ['operator.sessions.read', 'operator.sessions.write'];
const principal = id => 'ha-' + id + '@home.invalid';

export function prepare(options, prefix, config, template, network) {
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
    controlUi:{enabled:true, basePath:prefix+'/ui', allowedOrigins:[origin]},
    terminal:{enabled:false}
  });

  const users = [owner + ':1 ' + principal(owner) + ';'];
  for (const id of members)
    for (const admin of [0,1]) users.push(id + ':' + admin + ' ' + principal(id) + ';');
  const port = network?.['18791/tcp'];
  const enabled = /^[1-9][0-9]{0,4}$/.test(String(port)) && Number(port) <= 65535;
  // Reserve one managed definition. Never fall back to a shared HA account.
  const mcp = config.mcp ??= {};
  const servers = mcp.servers ??= {};
  const name = 'ha_household_assist';
  const previous = servers[name];
  if (previous && (previous.auth !== 'oauth' || previous.oauth?.identity !== 'per-requester' ||
      previous.command || previous.headers || previous.oauth.authProfileId))
    throw Error('Resolve conflicting ha_household_assist credentials before starting');
  const external = gateway.publicOrigin;
  // An explicit canonical HTTPS device origin is independent of HA ingress.
  // Fail closed for header-bearing clients if it is absent or invalid.
  let deviceUrl;
  if (typeof external === 'string' && /^https:\/\/[a-zA-Z0-9.-]+(:[0-9]+)?$/.test(external)) {
    try {
      const candidate = new URL(external);
      if (candidate.origin === external && external !== origin) deviceUrl = candidate;
    } catch { /* Invalid origin: retain the no-Origin-only policy. */ }
  }
  const deviceOrigins = deviceUrl
    ? [deviceUrl.origin, ...(!deviceUrl.port ? [deviceUrl.origin+':443'] : [])]
        .map(value => '"' + value + '" 1;').join('\n  ')
    : '';
  const active = previous?.enabled === true && enabled && !!external;
  if (active && !deviceUrl)
    throw Error('Use a separate HTTPS gateway.publicOrigin for device sign-in');
  const metadata = '/.well-known/ha-assist-client.json';
  const callback = '/oauth/mcp/callback';
  servers[name] = {
    enabled:active, url:origin+'/api/mcp/assist',
    transport:'streamable-http', auth:'oauth',
    oauth:{identity:'per-requester', ...(active ? {
      clientMetadataUrl:external+metadata, redirectUrl:external+callback
    } : {})},
    ...(previous?.toolFilter ? {toolFilter:previous.toolFilter} : {})
  };
  if (previous?.enabled && !active) console.warn('HA tools disabled: configure the device port and gateway.publicOrigin');
  const nginx = template
    .replace('@DEVICES@',enabled ? readFileSync(new URL('./devices.conf',import.meta.url),'utf8') : '')
    .replace('@DEVICE_ORIGINS@',deviceOrigins)
    .replace('@OAUTH@',active ? readFileSync(new URL('./oauth.conf',import.meta.url),'utf8')
      .replaceAll('@EXTERNAL@',external).replace('@PUBLIC_HOST@',new URL(external).host) : '')
    .replace('@USERS@',users.join('\n    ')).replace('@OWNER@',principal(owner))
    .replaceAll('@ORIGIN@',origin).replaceAll('@PREFIX@',prefix).replace('@HOST@',new URL(origin).host);
  return {config, nginx};
}

// Only manage the two database trees. Leave workspaces and unrelated files alone.
function storagePaths(home, uid) {
  const dir = home + '/.openclaw';
  const directories = [home,dir];
  const databases = [];
  const locks = [];
  for (const [folder,name] of [['state','openclaw'],['client','credentials']]) {
    const base = dir + '/' + folder;
    const lockDir = base + '/tmp/openclaw-' + uid;
    directories.push(base,base + '/tmp',lockDir);
    locks.push(lockDir);
    for (const suffix of ['', '-wal', '-shm', '-journal'])
      databases.push(base + '/' + name + '.sqlite' + suffix);
  }
  return {dir,directories,databases,locks};
}

export function prepareStorage(home, uid=1000, gid=1000) {
  const {dir,directories,databases,locks} = storagePaths(home,uid);
  for (const path of directories) {
    const entry = lstatSync(path,{throwIfNoEntry:false});
    if (!entry) mkdirSync(path,{mode:0o700});
    else if (!entry.isDirectory()) throw Error('Expected a real directory at ' + path);
    chownSync(path,uid,gid);
    chmodSync(path,0o700);
  }
  // Keep the lock and its contents. Only OpenClaw decides whether it is stale.
  for (const folder of locks) {
    for (const name of readdirSync(folder))
      if (/^state[.][a-f0-9]+[.]lock$/.test(name)) databases.push(folder + '/' + name);
  }
  for (const path of databases) {
    const entry = lstatSync(path,{throwIfNoEntry:false});
    if (!entry) continue;
    if (!entry.isFile() || entry.nlink !== 1) throw Error('Unsafe database path ' + path);
    chownSync(path,uid,gid);
    chmodSync(path,0o600);
  }
  return dir;
}

export function verifyStorage(home) {
  const {directories,databases} = storagePaths(home,process.getuid());
  for (const path of directories)
    accessSync(path,constants.R_OK | constants.W_OK | constants.X_OK);
  for (const path of databases)
    if (lstatSync(path,{throwIfNoEntry:false})) accessSync(path,constants.R_OK | constants.W_OK);
}

// HA administrators manage system packages; agents still run without root.
export function installPackages(packages = [], run = spawnSync) {
  if (!Array.isArray(packages) || !packages.every(name =>
      typeof name === 'string' && /^[a-z0-9][a-z0-9+.-]+$/.test(name) && !name.endsWith('-')))
    throw Error('packages must be a list of Debian package names');
  // Do not pass Supervisor credentials or other inherited secrets to package scripts.
  const env = {PATH:'/usr/sbin:/usr/bin:/sbin:/bin', HOME:'/root',
    LANG:'C', DEBIAN_FRONTEND:'noninteractive'};
  const missing = [...new Set(packages)].filter(name => {
    const result = run('/usr/bin/dpkg-query',['-W','-f=${db:Status-Status}','--',name],
      {env,encoding:'utf8',stdio:['ignore','pipe','ignore']});
    return result.status !== 0 || result.stdout !== 'installed';
  });
  if (!missing.length) return true;
  console.log('Installing additional Debian packages: ' + missing.join(', '));
  const apt = args => run('/usr/bin/apt-get',[
    '-o','Acquire::Retries=1','-o','Acquire::http::Timeout=15',
    '-o','Acquire::https::Timeout=15',...args
  ],{env,stdio:'inherit'}).status === 0;
  if (!apt(['-o','APT::Update::Error-Mode=any','update']) ||
      !apt(['install','-y','--no-install-recommends','--',...missing])) {
    console.warn('Additional package installation failed; continuing startup. Check package names and network access, then restart to retry.');
    return false;
  }
  return true;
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
    readFileSync(new URL('./ingress.conf', import.meta.url),'utf8'),data.network);
  installPackages(options.packages);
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
  verifyStorage(env.HOME);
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
