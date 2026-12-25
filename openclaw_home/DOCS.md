# OpenClaw Home

Install **OpenClaw Home** from the [fork](https://github.com/Akm0d/OpenClawHomeAssistant). The original **OpenClaw Assistant** is a separate installation. The new app starts fresh, does not import credentials and has no host ports enabled by default and no web terminal. Leave the previous app stopped if you would otherwise connect two bots to the same account.

## Owner setup

1. Use a current Supervisor that supplies the authenticated user ID and group headers over HTTP and WebSocket. Open HA through HTTPS. In Settings → People → Users, find your administrator account's 32-character user ID. Use the account ID, not a person entity ID.
2. In app Configuration put that ID in `owner_id`. Set `ha_origin` to the exact HTTPS origin used in the browser, for example `https://ha.example.org`, including a nonstandard port if applicable. No path or trailing slash. Leave `member_ids` empty. Save and start.
3. Choose Open Web UI, then Open OpenClaw. The link opens a new tab on the same HA origin to preserve OpenClaw's frame protections. Open through HA each time to refresh your ingress session. Never send someone the ingress URL.
4. Verify your profile matches `ha-<user-id>@home.invalid`. This is a local identifier with no mailbox. Configure a model using the Control UI. No provider secrets come with the app.
5. In Team → Roles assign your profile **manager** before enabling **guest** as the default. Save, reconnect and verify that you retain administration. Keep a backup from before this change.

## Household enrollment

Add one ordinary test user's ID to `member_ids` and restart. The app refuses member enrollment without the restricted guest default. Use a separate browser profile for each account. A member must see Guest, should be able to create a private chat, and must be denied the management console and other users' sessions. Check these on your HA version before adding real users. If you receive a 403, check the account ID, group headers, exact origin and Supervisor version. Do not share a Gateway token or turn off authentication.

Create an individual role by copying Guest, then allow that person's agent alongside Guest. Use a separate workspace per personal agent. The ingress ceiling for members is session read/write. It cannot grant administration, arbitrary plugin installation or infrastructure access. Configure supported messaging accounts separately, verify the sender link under Profile → Channel accounts, then bind the sender to the correct agent. Removing an HA ID and restarting blocks that HA login. Revoke linked channels and other credentials separately.

Shared speakers do not identify the speaker. Never use the owner login as a voice credential. This app has no external API port for Assist. No Alexa or messaging service is provisioned automatically.

## Optional device WebSocket

Leave **Network → 18790/tcp** blank unless you need native clients. The listener is off until Supervisor reports a host port and the app restarts. The gateway remains on container loopback 18789. Never publish ingress 8099.

1. Restrict access to the backend first. A Home Assistant host port can listen on LAN interfaces too. Use a firewall or private network to limit reachability to the TLS proxy. If you cannot restrict it, leave the port disabled.
2. Map container 18790/tcp to an unused Hearth port such as 18789 and restart. It accepts plaintext WebSocket upgrades only at `/`. HTTP pages, REST APIs and browser Origin requests are blocked. Client identity headers are discarded.
3. Terminate TLS with a private WebSocket-capable proxy. For Tailscale Serve running on the same host network as Hearth, first check `tailscale serve status`. With 8443 unused and the host port reachable on loopback, use `tailscale serve --bg --https=8443 http://127.0.0.1:18789`. Limit tailnet access to intended clients. Do not use Funnel. An isolated Tailscale container has its own loopback and needs a different route. Never replace an existing HTTPS service.
4. In the owner Control UI, use the device pairing flow with the external address `wss://<hearth-tailnet-name>:8443/`. Select node-only access for a node if available. The underlying owner RPC is `device.pair.setupCode` with `publicUrl` and `bootstrapProfile: "node"`. Keep setup codes private. Verify the device and requested role before approving any pending request. Confirm a reconnect using the issued device credential. An HA login alone grants no access here.
5. To disable, remove the dedicated proxy route, clear the host port and restart. Revoke paired devices separately. Verify the old URL no longer connects.

This listener accepts native OpenClaw WebSocket credentials, including existing authorized clients. It does not enforce a node-only role. Restrict it to trusted networks. Keep browser users on HA ingress.

## Boundaries and updates

For browser ingress, only Supervisor at 172.30.32.2 is admitted. The proxy rebuilds identity and scope headers, discarding cookies and caller-supplied credentials. Gateway trusts a loopback proxy within this container. Keep this one trust domain. Do not grant untrusted code execution, arbitrary skills or file access. Separate Gateways are appropriate for independent private data. HA sign-out does not guarantee an existing socket closes immediately. Remove the user and restart for immediate revocation.

The app owns its Gateway ingress, authentication, terminal, DM scope and Guest tool settings on each start. Other settings, roles, channels and state live under /data/home. Use the UI for changes and keep the configuration strict JSON. A missing model, stale Supervisor or incompatible UI can prevent chat. Back up the app including data before upgrades and restore the app and data together on rollback.

## Version numbers

In `3000.2026.12.18`, **3000** is the wrapper generation and **2026.12.18** is the OpenClaw version. For a wrapper release, increment only the generation in config.yaml and record the change in CHANGELOG.md. The updater preserves that generation. A new image for the same version adds a build number such as `.2`. The next upstream version starts without the build suffix.

After a merge affecting the app or updater, and hourly at minute 17, GitHub Actions checks the official stable container. It pins the multi-architecture digest, checks the ARM64 manifest, and tests the amd64 image and identity handoff before publishing. The old pin stays in place if a check fails. Actions schedules can be delayed. Enable automatic updates for OpenClaw Home in HA separately. The original Assistant app remains frozen in this fork.
