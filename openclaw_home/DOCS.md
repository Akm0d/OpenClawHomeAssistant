# OpenClaw Home

Install **OpenClaw Home** from the [fork](https://github.com/Akm0d/OpenClawHomeAssistant). The original **OpenClaw Assistant** is a separate installation. The new app starts fresh, does not import credentials and has no host ports enabled by default and no web terminal. Leave the previous app stopped if you would otherwise connect two bots to the same account.

## Owner setup

1. Use a current Supervisor that supplies the authenticated user ID and group headers over HTTP and WebSocket. Open HA through HTTPS. In Settings → People → Users, find your administrator account's 32-character user ID. Use the account ID, not a person entity ID.
2. In app Configuration put that ID in `owner_id`. Set `ha_origin` to the exact HTTPS origin used in the browser, for example `https://ha.example.org`, including a nonstandard port if applicable. No path or trailing slash. Leave `member_ids` empty. Save and start.
3. Choose Open Web UI or the sidebar entry. The Control UI runs in the Home Assistant panel on the same origin. The ingress proxy permits same-origin framing for the UI and keeps the upstream script hashes. After updating, close old tabs and launch from HA again. Open through HA each time to refresh your ingress session. Never send someone the ingress URL.
4. Verify your profile matches `ha-<user-id>@home.invalid`. This is a local identifier with no mailbox. Configure a model using the Control UI. No provider secrets come with the app.
5. In Team → Roles assign your profile **manager** before enabling **guest** as the default. Save, reconnect and verify that you retain administration. Keep a backup from before this change.

## Household enrollment

Add one ordinary test user's ID to `member_ids` and restart. The app refuses member enrollment without the restricted guest default. Use a separate browser profile for each account. A member must see Guest, should be able to create a private chat, and must be denied the management console and other users' sessions. Check these on your HA version before adding real users. If you receive a 403, check the account ID, group headers, exact origin and Supervisor version. Do not share a Gateway token or turn off authentication.

Create an individual role by copying Guest, then allow that person's agent alongside Guest. Use a separate workspace per personal agent. The ingress ceiling for members is session read/write. It cannot grant administration, arbitrary plugin installation or infrastructure access. Configure supported messaging accounts separately, verify the sender link under Profile → Channel accounts, then bind the sender to the correct agent. Removing an HA ID and restarting blocks that HA login. Revoke linked channels and other credentials separately.

Shared speakers do not identify the speaker. Never use the owner login as a voice credential. This app has no external API port for Assist. No Alexa or messaging service is provisioned automatically.

## Android and other native clients

OpenClaw reserves loopback 18790 for its MCP App sandbox. After upgrading, configure the new container port 18791 and point the TLS proxy at the chosen host port.

The separate **Network → 18791/tcp** port is off by default. The gateway stays on container loopback 18789. Never expose Supervisor ingress 8099. Only enable the port after restricting the plaintext backend to a TLS proxy. A host port can be reachable from the LAN.

1. Map 18791/tcp to an unused host port such as 18789 and restart. Check both `tailscale serve status` and `tailscale funnel status` on the proxy host. Preserve existing services. Confirm the proxy can actually reach the backend. A separate container may have its own loopback.
2. For phones without a VPN, use a dedicated public HTTPS listener. Example for a same-network-namespace proxy with unused 8443 and a verified loopback backend is `tailscale funnel --bg --https=8443 http://127.0.0.1:18789`. This makes the listener reachable from the Internet. For private tailnet access use Serve instead. Never forward the HA UI, an ingress URL or an HA identity header.
3. Use the device pairing flow as an administrator. Set the public URL to `wss://<hearth-tailnet-name>:8443/`. Select **node** for node features only or **limited** for native chat as well. The owner RPC is `device.pair.setupCode` with `publicUrl` and `bootstrapProfile`. Avoid the HTTPS full-access default. Even limited credentials include sensitive scopes. Give a phone only its own setup code and verify the resulting profile. A setup code is a secret. Do not put it in logs or messages.
4. Test over cellular with Wi-Fi and Tailscale off. Verify pairing, chat, reconnect after restart and revocation. Run this again with household roles enabled. Unbound credentials may be refused under role enforcement. Never issue one owner's credentials to another user.
5. Remove only the dedicated proxy route to stop public access. Clear the port mapping and restart to disable the backend. Revoke paired devices separately.

The root WebSocket accepts requests without an Origin header or with the exact configured separate HTTPS `gateway.publicOrigin` (including explicit `:443` for the default port). Windows Companion sends an Origin, so set `gateway.publicOrigin` to the same HTTPS origin as its native device endpoint, with no path or trailing slash, then restart the add-on so the proxy policy is regenerated. Unconfigured or invalid origins leave header-bearing clients denied; HA and unrelated origins remain denied. An allowed Origin is not authentication: the proxy still strips all HTTP identity headers, including Origin, and OpenClaw must authenticate the device. The listener accepts valid OpenClaw device credentials, including existing privileged credentials. Shared handshake and connection limits reduce bursts but cannot prevent denial of service. Keep the browser UI on HA ingress.

## Optional household controls

Enable Home Assistant's Model Context Protocol Server and review the entities exposed to Assist. In OpenClaw configure `gateway.publicOrigin` to the dedicated HTTPS device origin, e.g. `https://<hearth-tailnet-name>:8443`. Enable the managed `ha_household_assist` server in Settings → MCP, then restart the app. Without the mapping and public origin the server is disabled at startup. The proxy serves OAuth client metadata and forwards only GET requests for the native MCP callback with state. Keep callback query strings out of proxy logs.

This server uses `ha_origin` plus `/api/mcp/assist` with requester-specific OAuth. It offers HA Device control, which can change exposed devices. Use a separate personal agent with only the necessary tools. Guest has none. Each person needs to authorize their own HA account from a private session. Ingress sign-in does not authorize tools. The HA account selected at consent may differ from the ingress account. Never use an administrator session for someone else's consent.

Before enrollment test with two independent accounts and a harmless test entity. Verify the correct HA user in the activity log, denied access, separate session history, no credentials for an unlinked requester and revocation after restart. Do not assume dashboard visibility restricts API access. Disable the server and revoke HA grants if any check fails.

## Additional system packages

GitHub CLI (`gh`) is included in the image by default. Sign in to GitHub using OpenClaw's existing account flow; the app never provisions credentials on your behalf.

To add other Debian packages, use the app's Configuration page in Home Assistant (not OpenClaw's internal settings). For example:

```yaml
packages:
  - ripgrep
  - jq
  - ffmpeg
```

Save and restart the app. The default is an empty list. The app checks installed packages and uses APT to install only missing names from the image's configured repositories. Package installation requires repository connectivity; if APT fails, startup continues and the next restart retries missing packages. Invalid entries are rejected. Use package names only, not commands, flags, URLs or version expressions.

The list persists across app updates, and packages are restored when a new container starts. Removing a name does not actively uninstall an existing package; it stops requesting that package in future containers. This is an administrator-controlled, container-wide setting, not an agent capability. Install only trusted packages; package setup scripts run as root inside the container before OpenClaw starts as its normal unprivileged user.

## Boundaries and updates

For browser ingress, only Supervisor at 172.30.32.2 is admitted. The proxy rebuilds identity and scope headers, discarding cookies and caller-supplied credentials. Gateway trusts a loopback proxy within this container. Keep this one trust domain. Do not grant untrusted code execution, arbitrary skills or file access. Separate Gateways are appropriate for independent private data. HA sign-out does not guarantee an existing socket closes immediately. Remove the user and restart for immediate revocation.

The app owns its Gateway ingress, authentication, terminal, DM scope and Guest tool settings on each start. Other settings, roles, channels and state live under /data/home. Use the UI for changes and keep the configuration strict JSON. A missing model, stale Supervisor or incompatible UI can prevent chat. Back up the app including data before upgrades and restore the app and data together on rollback.

## Version numbers

In `3000.2026.12.18`, **3000** is the wrapper generation and **2026.12.18** is the OpenClaw version. For a wrapper release, increment only the generation in config.yaml and record the change in CHANGELOG.md. The updater preserves that generation. A new image for the same version adds a build number such as `.2`. The next upstream version starts without the build suffix.

After a merge affecting the app or updater, and hourly at minute 17, GitHub Actions checks the official stable container. It pins the multi-architecture digest, checks the ARM64 manifest, and tests the amd64 image and identity handoff before publishing. The old pin stays in place if a check fails. Actions schedules can be delayed. Enable automatic updates for OpenClaw Home in HA separately. The original Assistant app remains frozen in this fork.
