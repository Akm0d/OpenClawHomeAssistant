# OpenClaw Home for Home Assistant

Add `https://github.com/Akm0d/OpenClawHomeAssistant` to the Home Assistant app store repositories and choose **OpenClaw Home**. Follow the [owner setup and household enrollment guide](openclaw_home/DOCS.md).

This fork tracks the versioned official OpenClaw container. The app adds one ingress proxy and a startup configuration script. It requires an HTTPS Home Assistant origin and a Supervisor that forwards user IDs and groups. No shared token, host ports, SSH, or bundled terminal are required.

The older **OpenClaw Assistant** remains available for existing installs. Its npm pin is frozen in this fork. Its data and instructions below are separate from OpenClaw Home.

---

# OpenClaw Assistant – Home Assistant App/Add-on

## [Join our Discord Server!](https://discord.gg/xeHeKu9jYp)
<img width="1038" height="597" alt="image" src="https://github.com/user-attachments/assets/6dae3918-7bad-4e89-9695-c7f549e8abda" />
<img width="1536" height="542" alt="ChatGPT Image Feb 25, 2026, 11_37_02 PM" src="https://github.com/user-attachments/assets/ea662d87-5414-4c01-ac48-cb8f731a4988" />


### OpenClaw Home Assistant integration is available now!  https://github.com/techartdev/OpenClawHomeAssistantIntegration

This repository contains a Home Assistant add-on that runs **OpenClaw** inside **Home Assistant OS (HAOS)**.

> Upstream rename history (FYI): clawdbot → moltbot → **openclaw** (final).

## Key Features

- **AI Gateway** — OpenClaw server with chat, skills, and automation capabilities
- **Web Terminal** — browser-based terminal embedded in Home Assistant
- **Assist Pipeline** — use OpenClaw as a conversation agent via the OpenAI-compatible API
- **Browser Automation** — Chromium included for web scraping and automation skills
- **Proxy Support** — optional outbound `http_proxy` setting for HTTP/HTTPS traffic
- **Persistent Storage** — skills, config, and workspace survive add-on updates
- **Bundled Tools** — git, vim, nano, bat, fd, ripgrep, curl, jq, python3, pnpm, Homebrew

## Supported Architectures

| Architecture | Supported |
|---|---|
| amd64 | ✅ |
| aarch64 (RPi 4/5) | ✅ |
| armv7 (RPi 3) | ✅ |

## Documentation

- **[Full documentation →](DOCS.md)** — installation, configuration, use cases, troubleshooting, and more
- **[Security Risks & Disclaimer →](SECURITY.md)** — important risks to understand before using this add-on

## Install

1. Home Assistant → **Settings → Add-ons → Add-on store**
2. **⋮ → Repositories**
3. Add this repo:
   - `https://github.com/techartdev/OpenClawHomeAssistant`
4. Install **OpenClaw Assistant**

## Star History

[![Star History Chart](https://star-history.dera.page/svg?repos=techartdev/OpenClawHomeAssistant&type=date&legend=top-left)](https://star-history.dera.page/#techartdev/OpenClawHomeAssistant&type=date&legend=top-left)

## Support / Donations

If you find this useful and you want to bring me a coffee to make more useful things, or support the project, use the link below:
- https://revolut.me/vanyo6dhw

