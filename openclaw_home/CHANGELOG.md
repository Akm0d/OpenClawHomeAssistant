# Changelog

## 3008.2026.12.25

- Permit the configured native HTTPS Origin (including explicit default port 443) on the device WebSocket listener for Windows Companion. Preserve no-Origin clients, reject other origins, and keep HA identity headers out of native connections.

## 3007.2026.12.25

- Bundle OpenClaw 2026.12.25 (sha256:2bff523f8473).

## 3007.2026.12.24

- Bundle OpenClaw 2026.12.24 (sha256:64a7b4e0aea6).

## 3007.2026.12.23

- Bundle OpenClaw 2026.12.23 (sha256:909fb2622dd9).

## 3007.2026.12.22

- Bundle OpenClaw 2026.12.22 (sha256:34a5a0231fd3).

## 3007.2026.12.21

- Move the optional device proxy to container port 18791 to avoid OpenClaw's MCP App sandbox on 18790. Reconfigure the Network mapping and TLS proxy after updating.

## 3006.2026.12.21

- Include GitHub CLI (`gh`) in the image by default.
- Add an optional Home Assistant `packages` list for additional Debian packages, installed when missing at startup.

## 3005.2026.12.21

- Fix a 502 Bad Gateway error when OpenClaw sends large response headers while loading the Home Assistant panel.

## 3004.2026.12.21

- Open the Control UI directly inside Home Assistant. Only same-origin framing is allowed.
- Keep browser WebSocket connections inside the HA ingress route. Close old tabs and reopen from the sidebar after updating.

## 3003.2026.12.21

- Bundle OpenClaw 2026.12.21 (sha256:38464f4e1e14).

## 3003.2026.12.20

- Support Android pairing behind a TLS proxy and optional Home Assistant Device control with per-requester OAuth.

- Add an optional WebSocket listener for paired devices. Assign a host port in Network and restart to enable it. Browser access stays on Home Assistant ingress.

## 3002.2026.12.20

- Repair private client credentials, SQLite sidecars and lock directories on startup. Preserve existing lock contents and check access as the gateway user.

## 3001.2026.12.20

- Prepare the private SQLite directory before gateway startup and repair existing database permissions in place.
- Restore the app icon, logo, Info page and a branded ingress launch page.

## 3000.2026.12.20

- Bundle OpenClaw 2026.12.20 (sha256:d6eae95692e0).

## 3000.2026.12.19

- Bundle OpenClaw 2026.12.19 (sha256:be0414d511de).

## 3000.2026.12.18

- Start from the official OpenClaw 2026.12.18 image with a new isolated data directory.
- Admit explicitly enrolled Home Assistant users through Supervisor ingress.
