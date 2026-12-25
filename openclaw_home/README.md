# OpenClaw Home

Open your own OpenClaw workspace with your Home Assistant account. Home Assistant handles sign-in through Ingress.

## First launch

1. Open Home Assistant over HTTPS. Find your administrator account under **Settings → People → Users**.
2. In **Configuration**, enter the 32-character user ID in `owner_id` and your HTTPS origin in `ha_origin` (for example, `https://ha.example.org`). Omit the path and trailing slash. Leave `member_ids` empty.
3. Save, start the app, then choose **Open Web UI → Open OpenClaw**. Configure your model in the new tab.

## Household access

Back up the app, assign yourself **Manager**, then set **Guest** as the default. Reconnect and verify your access before enrolling others. See **Documentation** for the household access checks.

Always launch from Home Assistant. Keep the ingress URL private.

## Native devices

An optional WebSocket port is available under **Network**. Leave it blank unless you have a dedicated TLS proxy. See **Documentation** for Android pairing, Tailscale Funnel and per-user HA authorization.
