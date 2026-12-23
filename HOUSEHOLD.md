# Household setup

This fork hosts the Gateway. The Supervisor panel is for administrators. It can show setup credentials and a writable terminal. Keep that panel private.

## Install and maintain

1. After merge, add https://github.com/Akm0d/OpenClawHomeAssistant to the Home Assistant app store repositories. Back up existing data before changing installations. A different repository can give the app a different data directory.
2. Check host port availability, especially 18789 and 48099. Keep the default loopback binding for initial setup. Leave automatic HA MCP configuration off. Never distribute the Gateway token to household members.
3. Enable Actions in the fork if needed. Run Update stable OpenClaw on main. Every six hours it compares the latest stable OpenClaw GitHub tag with the npm pin. A newer stable release must build on amd64 and report the expected CLI version before a bot can push the three release files. Main must permit that push. The workflow does not sync the wrapper, install updates on a device or restart Home Assistant. Review wrapper changes separately.
4. Test the actual target architecture and restore procedure before enabling Supervisor automatic updates. Disable the workflow to pause future bumps. Restore the prior app and data backup together if a migration fails.

## Test two separate paths

- Shared Assist or speakers. Use a dedicated low-privilege Guest backend. The optional companion integration uses a Gateway credential and a configured voice agent. An agent selector or conversation ID alone cannot contain a privileged credential. Keep privileged credentials out of that integration. Leave shared voice disconnected from the personal Gateway until a restricted credential is verified or use an isolated Guest Gateway.
- Personal browser. Use independent OpenClaw profiles via an authenticated ingress such as a trusted identity proxy or Tailscale Serve. A Home Assistant dashboard link alone does not pass the user's identity. For HA-only sign-in, a separate family-facing integration must verify the HA session server-side, map the stable HA user ID to a verified OpenClaw principal, and preserve it on WebSocket upgrades. This fork does not implement that handoff. Never trust a user ID supplied in a dashboard card. Do not forward the setup panel.

## Stage roles privately

[Example fragment](examples/family.roles.json) is for review on a test Gateway. Do not replace the live configuration with it. It contains no owner assignment. Keep a separate administrative recovery path, preserve existing agents and administrator grants, and establish a verified administrator assignment before enforcing a default. Validate the combined configuration on the installed OpenClaw version. If unavailable, leave personal access off.

1. Give Guest a clean workspace without shared personal files, secrets, connectors or privileged skills. The example denies Guest tools. Role scopes are ceilings. Session separation alone cannot isolate a shared workspace.
2. In Settings → Team → Roles assign one member role per verified person. Unassigned identities have no access. Each example member can initially use only Guest and their own sessions. Keep the identity mapping private.
3. To add a personal agent, create its own workspace and add its ID only to that member's agents list. Check skill and tool permissions before enabling personal skill imports. Use separate Gateways for independent trust boundaries.
4. In Profile → Channel accounts, connect an admitted sender by one-time direct message where supported. Verify the resulting link and configure the appropriate account or peer binding separately. Check channel access rules and explicit owner grants. Linking alone does not route a message to a personal agent.

## Acceptance checks before rollout

Use two ordinary test accounts, an unassigned account and a shared speaker. Confirm separate verified profiles, denial of another user's sessions and agents by direct request, and no access to setup, tools or the terminal. Verify no private state changed after refused actions. Link a test sender, verify routing, revoke it, and confirm access stops. Test logout, role changes and reconnection. Never use real family data in public test fixtures.

[OpenClaw roles](https://docs.openclaw.ai/gateway/config-gateway) · [Identity links](https://docs.openclaw.ai/concepts/user-model) · [Companion integration](https://github.com/techartdev/OpenClawHomeAssistantIntegration)
