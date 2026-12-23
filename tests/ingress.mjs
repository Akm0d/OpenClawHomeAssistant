import assert from 'node:assert/strict';
const headers = {'x-ingress-path':'/api/hassio_ingress/test','x-remote-user-id':'a'.repeat(32),
  'x-remote-user-groups':'system-admin',origin:'https://ha.example'};
async function request(extra) {
  return fetch('http://home:8099/',{headers:{...headers,...extra},redirect:'manual'});
}
for (const bad of [{'x-remote-user-groups':''},{'x-remote-user-id':'b'.repeat(32)},
  {'x-ingress-path':'/other'},{origin:'https://other.example'}])
  assert.equal((await request(bad)).status,403);
const landing = await request({'sec-fetch-dest':'iframe'});
assert.match(await landing.text(),/Open OpenClaw/);
const ui = await request({});
assert.equal(ui.status,200);
assert.match(await ui.text(),/openclaw/i);
console.log('Ingress owner, unknown user, group, origin, path and UI checks passed');
