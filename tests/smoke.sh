#!/usr/bin/env bash
set -euo pipefail
# Isolated CI stand-in for Supervisor. No host ports or production credentials.
docker network create --internal --subnet 172.30.32.0/24 ha-test
cleanup() {
  docker logs home 2>&1 | tail -60 || true
  docker rm -f home supervisor || true
  docker network rm ha-test || true
}
trap cleanup EXIT
docker run -d --name supervisor --network ha-test --ip 172.30.32.2 \
  --entrypoint node openclaw-check -e '
  require("node:http").createServer((req,res)=>res.end(JSON.stringify({
    data:{ingress_entry:"/api/hassio_ingress/test"}
  }))).listen(80)'
mkdir -p "$RUNNER_TEMP/ha"
echo '{"ha_origin":"https://ha.example","owner_id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","member_ids":[]}' > "$RUNNER_TEMP/ha/options.json"
docker run -d --name home --network ha-test -e SUPERVISOR_TOKEN=test \
  -v "$RUNNER_TEMP/ha:/data" openclaw-check
for i in {1..90}; do
  test "$(docker inspect -f '{{.State.Running}}' home)" = true
  if docker exec home node -e 'fetch("http://127.0.0.1:18789/healthz").then(r=>process.exit(+!r.ok)).catch(()=>process.exit(1))'; then break; fi
  sleep 2
done
docker exec -i supervisor node --input-type=module < ../tests/ingress.mjs
