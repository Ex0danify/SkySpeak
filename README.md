<div align="center">
  <a id="readme-top"></a>

  <h1>
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/brand/logo-stacked-dark.svg" />
      <img src="./docs/brand/logo-stacked-light.svg" alt="SkySpeak" width="260" />
    </picture>
  </h1>

  <p>A self-hosted browser voice client for TeamSpeak 3 and TeamSpeak 6.</p>

  [![License](https://img.shields.io/badge/license-AGPL--3.0--only-065682?style=flat-square)](./LICENSE)
  [![Vibe coded](https://img.shields.io/badge/vibe%20coded-with%20Claude-d97757?style=flat-square)](#ai-use)
  <br />
  [![TeamSpeak](https://img.shields.io/badge/TeamSpeak-3%20%7C%206-2580C3?style=flat-square)](https://www.teamspeak.com/)
  [![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.5-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
  [![Vue](https://img.shields.io/badge/Vue-3-42B883?style=flat-square&logo=vuedotjs&logoColor=white)](https://vuejs.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

  <p>
    <a href="./docs/README.en.md">English documentation</a> ·
    <a href="./docs/README.de.md">Deutsche Dokumentation</a>
  </p>
</div>

> [!WARNING]
> **Heavy work in progress.** SkySpeak is under active, large-scale development. Until 1.0, expect breaking changes (configuration, database, APIs and the user interface) between versions, and bugs. Pin a version if you depend on it.

> [!NOTE]
> **Coming from WebSpeak?** This project was called WebSpeak until version 0.11. The rename changed the environment variables (`WEBSPEAK_*` is now `SKYSPEAK_*`), the data files (`data/gateway.db`, `data/logs/gateway.log`) and the browser storage, and nothing is migrated. Rename the variables in `.env`, start with an empty data directory and set the gateway up again. Browsers forget their preferences and remembered identities.

## Overview

SkySpeak lets people join a TeamSpeak voice channel from the browser, without installing a desktop client. You run the gateway yourself: it holds the TeamSpeak connections, and the browser handles the interface and the audio. Servers, access and data stay under your control in the admin console.

<p align="center"><img src="./docs/screenshots/skyspeak-en.png" alt="The SkySpeak voice workspace with the channel tree, members and channel chat" width="100%" /></p>

- **TeamSpeak 3 and 6**, the protocol is detected automatically, IPv6 targets included.
- **Voice** with Opus, voice activation, microphone test, per-member volume and optional browser-side noise suppression. WebRTC is an optional low-latency transport.
- **Chat** in channels, on the server and in private messages, plus pokes and whisper targets.
- **Screen sharing** between browsers and native TeamSpeak 6 clients, peer to peer.
- **Admin console** for servers, access policy, invite links, relays, sessions, logs, diagnostics and backups.
- **English and German**, light and dark theme, desktop and phone layouts, keyboard and screen reader support.

## Quick start

Docker Compose is the recommended way to run it. You need Docker Engine with the Compose plugin.

```bash
git clone --depth 1 https://github.com/Ex0danify/SkySpeak.git
cd SkySpeak
cp .env.example .env   # set SKYSPEAK_ADMIN_PASSWORD, at least 12 characters
mkdir data
docker compose up -d --build
```

Then open `http://<your-host>:3040/admin`, sign in and add your TeamSpeak servers. Release packages for Windows x64 and Linux x64, running from source, HTTPS, WebRTC and relays are covered in the documentation ([English](./docs/README.en.md#-deployment), [Deutsch](./docs/README.de.md#-bereitstellung)).

## Translations

English and German ship. To add a language, run `npm run i18n:create <code>` (for example `fr`), translate the generated files, and run `npm --prefix web run check:i18n && npm test`. The full workflow is in [CONTRIBUTING.md](./CONTRIBUTING.md#translations-i18n).

## AI use

This project is vibe coded: most of the code, tests and documentation are written with AI assistance (Claude Code), directed by the maintainer. A large automated test suite backs it, but treat it like any young software and review it before trusting it with anything sensitive.

## Attribution

SkySpeak began as a fork of [EchoSixHIYA/WebSpeak-client-for-TeamSpeak](https://github.com/EchoSixHIYA/WebSpeak-client-for-TeamSpeak) at version 0.2.7. EchoSixHIYA created the original project, WebSpeak. SkySpeak has since been developed separately, with its own TeamSpeak client and a new interface, and is not affiliated with the original. The original is licensed under the AGPL-3.0-only like this project, and its copyright and license notices are kept.

Thanks to everyone who contributed to the original project, including [LainHE](https://github.com/LainHE) ([PR #2](https://github.com/EchoSixHIYA/WebSpeak-client-for-TeamSpeak/pull/2): translation of browser-side errors and prompts).

## Trademarks

TeamSpeak is a trademark of TeamSpeak Systems GmbH. SkySpeak is an independent project and is not affiliated with, endorsed by, or sponsored by TeamSpeak Systems GmbH. The name is used only to describe the servers SkySpeak connects to. The TeamSpeak client protocol code in this repository is an independent, interoperable implementation that contains no TeamSpeak source code or binaries.

## License

SkySpeak is released under the [GNU Affero General Public License v3.0 only](./LICENSE). If a modified version is offered to users over a network, its corresponding source code must be offered under AGPL-3.0.

<div align="right"><a href="#readme-top">Back to top ↑</a></div>
