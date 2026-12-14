# Browser protocol rules

Adds to the root [AGENTS.md](../../AGENTS.md). These files are the contract between gateway and web app, and both compile them. Ask before changing them.

- **Dependency free.** No npm package, no `node:*`, no import from outside this folder.
- **Every change changes `PROTOCOL_VERSION`,** a fingerprint of the declarations without comments. Run `npx vitest run test/protocolVersion.test.ts`, it names the new value for `protocolVersion.ts`. Open browsers then reload once. Say so in the pull request.
- **Adding a frame or a command:** follow [CONTRIBUTING.md](../../CONTRIBUTING.md#add-a-frame-or-a-command). The compilers lead you through the gateway's checks and the web's handlers.
- **Fields the gateway always sends are required.** There are no older gateways or web apps to stay compatible with.
- **Text for people is a code.** Send `code` and `params`, never a sentence to show. Each code needs an `err_<CODE>` or `adminErr_<CODE>` text in every language.
- **Two barrels.** Socket frames go through `index.ts`, HTTP bodies through `http/index.ts`.

Which file holds what: [docs/architecture.md](../../docs/architecture.md#browser-protocol-srcprotocol).
