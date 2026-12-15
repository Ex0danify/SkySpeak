<div align="center">
  <h1>
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/brand/logo-stacked-dark.svg" />
      <img src="./docs/brand/logo-stacked-light.svg" alt="SkySpeak" width="260" />
    </picture>
  </h1>

  <p>A self-hosted browser client for TeamSpeak 3 and TeamSpeak 6.</p>

  [![License](https://img.shields.io/badge/license-AGPL--3.0--only-065682?style=flat-square)](./LICENSE)
  [![Vibe coded](https://img.shields.io/badge/vibe%20coded-with%20Claude-d97757?style=flat-square)](#ai-use)
  <br />
  [![TeamSpeak](https://img.shields.io/badge/TeamSpeak-3%20%7C%206-2580C3?style=flat-square)](https://www.teamspeak.com/)
  [![Node.js](https://img.shields.io/badge/Node.js-%3E%3D24-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
  [![Vue](https://img.shields.io/badge/Vue-3-42B883?style=flat-square&logo=vuedotjs&logoColor=white)](https://vuejs.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
</div>

> [!WARNING]
> This project does not offer or include a TeamSpeak™ server!
>
> SkySpeak is under active development. Until 1.0, a new version can break the configuration, the database and the interface. Pin a version if you depend on it.

## About

SkySpeak offers an easy way to connect to TeamSpeak servers via a web browser. Users can join a TeamSpeak™ server without needing to install any client on their device, making it as convenient as joining a Discord server.
Basic moderation- and server -management capabilities are included. To fully manage and configure a TeamSpeak server
the official TeamSpeak™ client is still required.


<p align="center"><img src="./docs/screenshots/skyspeak-en.png" alt="The SkySpeak voice workspace with the channel tree, the member list and the channel chat" width="720" /></p>

## Documentation

Installation, configuration and usage are documented in the [wiki](https://github.com/Ex0danify/SkySpeak/wiki).

## Contributing

[CONTRIBUTING.md](./CONTRIBUTING.md) shows how to set up and make a change, and links to the guides for testing, code quality, translations and releases. [docs/architecture.md](./docs/architecture.md) explains how the code is organised.

## AI use

This project is vibe coded: most of the code, tests and documentation are written with AI assistance (Claude Code), directed by the maintainer. A large automated test suite backs it, but treat it like any young software and review it before trusting it with anything sensitive.

## Attribution

SkySpeak started as a fork of [WebSpeak](https://github.com/EchoSixHIYA/WebSpeak-client-for-TeamSpeak) by EchoSixHIYA and has been developed separately since. It is not affiliated with the original project. Both are licensed under the AGPL-3.0-only, and the original copyright and license notices are kept. Thanks to everyone who contributed to the original!

The TeamSpeak client in this repository is written from scratch. It builds on the protocol groundwork of the [HoneyBBQ/teamspeak-js](https://github.com/HoneyBBQ/teamspeak-js) (MIT) and on the public protocol documentation of the TeamSpeak reverse-engineering community. WebRTC uses [werift](https://github.com/shinyoshiaki/werift-webrtc) (MIT). Opus audio uses [libopus](https://opus-codec.org/) (BSD-3-Clause), built to WebAssembly and bundled in the repository.

## Trademarks

TeamSpeak is a trademark of TeamSpeak Systems GmbH. SkySpeak is an independent project and is not affiliated with, endorsed by, or sponsored by TeamSpeak Systems GmbH. The name is used only to describe the servers SkySpeak connects to. The TeamSpeak client code in this repository is an independent, interoperable implementation.

## License

SkySpeak is released under the [GNU Affero General Public License v3.0 only](./LICENSE). If a modified version is offered to users over a network, its corresponding source code must be offered under the AGPL-3.0 as well.
