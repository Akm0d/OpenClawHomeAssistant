#!/usr/bin/env bash
set -euo pipefail
# Verify the bundled CLI as the same unprivileged user as the gateway.
docker run --rm --network none --user node --entrypoint gh openclaw-check --version
# Exercise a real optional APT installation in a disposable CI image.
docker run --rm --entrypoint node openclaw-check --input-type=module -e '
  import {installPackages} from "/opt/home/start.mjs";
  import {execFileSync} from "node:child_process";
  if (!installPackages(["hello"]) || !installPackages(["hello"])) process.exit(1);
  execFileSync("/usr/bin/hello",{stdio:"inherit"});'
# Isolated CI stand-in for Supervisor. No host ports or production credentials.
docker network create --internal --subnet 172.30.32.0/24 ha-test
cleanup() {
  docker logs home 2>&1 | tail -60 || true
  docker rm -f home supervisor || true
  docker network rm ha-test || true
}
trap cleanup EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost,DNS:ha.example \
  -keyout "$RUNNER_TEMP/phone.key" -out "$RUNNER_TEMP/phone.crt" 2>/dev/null
docker run -d -v "$RUNNER_TEMP/phone.key:/phone.key:ro" -v "$RUNNER_TEMP/phone.crt:/phone.crt:ro" --name supervisor --network ha-test --ip 172.30.32.2 \
  --entrypoint node openclaw-check -e '
  const fs=require("node:fs");
  require("node:tls").createServer({key:fs.readFileSync("/phone.key"),cert:fs.readFileSync("/phone.crt")},socket=>{
    const backend=require("node:net").connect(18790,"home");
    socket.on("error",()=>backend.destroy());
    backend.on("error",()=>socket.destroy());
    socket.pipe(backend).pipe(socket);
  }).listen(8443);
  let first=true;
  require("node:http").createServer((req,res)=>res.end(JSON.stringify({
    data:{network:{"18790/tcp":first ? (first=false,18789) : null},ingress_entry:"/api/hassio_ingress/test"}
  }))).listen(80)'
mkdir -p "$RUNNER_TEMP/ha"
echo '{"ha_origin":"https://ha.example","owner_id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","member_ids":[],"packages":["gh"]}' > "$RUNNER_TEMP/ha/options.json"
mkdir -p "$RUNNER_TEMP/ha/home/.openclaw"
echo '{"gateway":{"publicOrigin":"https://devices.example"},"mcp":{"servers":{"ha_household_assist":{"enabled":true,"auth":"oauth","oauth":{"identity":"per-requester"}}}}}' > "$RUNNER_TEMP/ha/home/.openclaw/openclaw.json"
docker run -d --name home --network ha-test -e SUPERVISOR_TOKEN=test \
  -v "$RUNNER_TEMP/ha:/data" openclaw-check
check_ingress() {
for i in {1..90}; do
  test "$(docker inspect -f '{{.State.Running}}' home)" = true
  if docker exec home node -e 'fetch("http://127.0.0.1:18789/readyz").then(r=>process.exit(+!r.ok)).catch(()=>process.exit(1))'; then break; fi
  sleep 2
done
docker exec -e MEMBER="$1" -i supervisor node --input-type=module < ../tests/ingress.mjs
 }
check_ingress no
docker exec -e PHASE=link -i supervisor node --input-type=module < ../tests/identity.mjs
docker cp ../tests/browser.conf supervisor:/tmp/browser.conf
docker exec supervisor /usr/sbin/nginx -c /tmp/browser.conf
mkdir -p "$RUNNER_TEMP/ha-browser"
cp ../tests/browser.mjs "$RUNNER_TEMP/ha-browser/"
npm install --prefix "$RUNNER_TEMP/ha-browser" --ignore-scripts --no-audit --no-fund playwright-core@1.56.1
node "$RUNNER_TEMP/ha-browser/browser.mjs"
# Reopen persisted settings with a second agent and the default role enabled.
docker stop home
docker run --rm --network none -v "$RUNNER_TEMP/ha:/data" --entrypoint node openclaw-check -e '
  const fs=require("node:fs");
  const path="/data/home/.openclaw/openclaw.json";
  const dir="/data/home/.openclaw";
  for (const name of ["state","client"]) {
    const base=dir+"/"+name;
    const tmp=base+"/tmp/openclaw-1000";
    fs.mkdirSync(tmp,{recursive:true});
    for (const folder of [base,base+"/tmp",tmp]) {
      fs.chownSync(folder,0,0);
      fs.chmodSync(folder,0o700);
    }
  }
  const db=dir+"/client/credentials.sqlite";
  if (fs.existsSync(db)) fs.chownSync(db,0,0);
  const cfg=JSON.parse(fs.readFileSync(path));
  cfg.gateway.roles.default="guest";
  cfg.agents.entries.private={name:"Private"};
  fs.writeFileSync(path,JSON.stringify(cfg));
  const opts=JSON.parse(fs.readFileSync("/data/options.json"));
  opts.member_ids=["b".repeat(32)];
  fs.writeFileSync("/data/options.json",JSON.stringify(opts));'
docker start home
check_ingress yes
docker exec -e PHASE=verify -i supervisor node --input-type=module < ../tests/identity.mjs
docker exec supervisor node -e '
  const s=require("node:net").connect(18790,"home");
  s.setTimeout(4000,()=>process.exit(1));
  s.on("connect",()=>process.exit(1));
  s.on("error",e=>process.exit(+(e.code!=="ECONNREFUSED")));'
