# Architecture

Where code lives, which way imports point, how files are named, and which gates enforce it. Scope: the gateway (`src/`, Node and TypeScript) and the web app (`web/src/`, Vue 3). Setup and how to make a change are in [CONTRIBUTING.md](../CONTRIBUTING.md), testing in [testing.md](testing.md) and translations in [translations.md](translations.md). The reasons behind the bigger choices are in [docs/adr](adr/README.md).

## Overview

The browser talks to the gateway over one WebSocket (`modules/voice`) and a few HTTP routes (`transport/http`). What goes over the WebSocket is declared once in `src/protocol`, which both sides compile (see [Browser protocol](#browser-protocol-srcprotocol)). The gateway joins TeamSpeak 3 and TeamSpeak 6 servers through its own in-repo TeamSpeak client (`lib/teamspeak`, driven by `modules/teamspeak`) and carries voice and screen share between them and the browsers (`modules/voice`, `modules/screenShare`, optionally over WebRTC). `modules/admin` serves the administration console; its settings, invites and sessions live in SQLite (`node:sqlite`, `infra/persistence`). With `SKYSPEAK_MODE=relay`, `index.ts` loads `relay.ts`, which starts only the acceleration relay (`modules/relay`) instead of the gateway; `relay.ts` is also a standalone entry point.

## Principles

1. **Group by feature, not by file kind.** Everything one feature owns lives in one folder. Kind folders (`components/`, `composables/`) exist only inside a feature or in `shared/`. A feature is deleted by removing its folder.
2. **One-way dependencies.** Imports point down the layer list, never up and never sideways. `dependency-cruiser` enforces this; review does not have to. The gateway modules are one ordered, acyclic graph: a module imports only those before it (see [the ADR](adr/0001-gateway-modules-form-an-ordered-graph.md)). When a lower module needs something a higher one knows, the lower one owns an interface and the higher one implements it: `join` owns `GatewayPolicy` and `admin` implements it, `voice` owns `SessionRecorder`. The roots pass the implementation in. Where an interface would be too much, they pass a callback.
3. **The public surface is `index.ts`.** Other folders import a feature or module through its barrel only.
4. **Names say the role, folders carry the context.** No `utils`, `helpers`, `common` or `misc` basenames (the one exception is `shared/i18n/common/`). A file name does not repeat its folder (`voice/webrtc/mixer.ts`), unless what is left would not say enough on its own (`voice/audio/audioUplink.ts`). Role files imported from many places keep the feature as a prefix (`chatStore.ts`, `chatTypes.ts`).
5. **camelCase files and folders.** PascalCase only for Vue components and, by convention, for types. Only `scripts/*.mjs` use kebab-case.
6. **Tests sit next to the code**, named `name.aspect.test.ts`.
7. **Hot paths keep closure state.** Audio nodes, decoders, timers, PCM buffers, peers and sockets are never in Pinia or a `ref`. No per-frame persistent logging.
8. **Files have a size budget.** Sizes are counted in code lines, so blank and comment lines are free. No file goes over 400, or 600 for translation files and fixtures. Files over 250 (tests: 300) are listed in `scripts/budget/size-policy.json` with their current size and may only shrink. CI rejects a pull request that loosens this or any other budget without the `budget-change` label. The project this one was forked from had files of more than 10,000 lines. The limits keep that from growing back, since splitting such a file later is far harder than keeping it small.
9. **Functions have a size budget too.** ESLint limits their length, complexity, parameters and nesting, and how many modules a file imports. What was already over is counted in `eslint-suppressions.json` and may only shrink. The numbers are in [code-quality.md](code-quality.md#function-limits).

## Web app (`web/src/`)

```
web/src/
  main.ts, App.vue            # bootstrap: router, Pinia
  views/                      # one route = one file; composes features, owns no logic
    ClientLayout.vue          # parent route of join and room: calls useRoomSession() once and provides it
    JoinView, RoomView, AdminView, DemoView, UiGallery (dev only, sections in gallery/)
    clientRoutes.ts
  features/
    room/                     # connected workspace and its assembler (useRoomSession.ts, useRoomContext.ts)
      audioSettings/ channelEdit/ chat/ contextMenu/ dock/ events/ members/ moderation/ profile/ shell/ whisper/
    voice/                    # engine/ (microphone, playback, output, WebRTC transport), audio preferences, stores/
    screenShare/              # capture, peers, stats, viewer UI, stores/
    session/                  # BASE: socket, message router, session actions, ICE servers, sessionStore
    identity/                 # BASE: stored TeamSpeak identities, their picker and manager, security level upgrades
    join/  demo/              # screens
    admin/                    # the console, laid out like room: core/ ui/ shell/ and one folder per page (dashboard/ gateway/ web/ users/ diagnostics/), plus settings/ for what the gateway and web pages share and events/ for the event log the dashboard and diagnostics show
  shared/
    ui/<name>/                # design-system components: .vue files, a cva file, index.ts
    components/ composables/ lib/ services/
    i18n/                     # useI18n() registry, useFormat(), localizedText, the common module
    styles/                   # main.css (Tailwind v4 entry), tokens.css
  testSupport/                # fakes and harnesses shared by tests
```

### Layers

```
views  ->  features/room  ->  features/{voice, screenShare, join, admin, demo}  ->  features/{session, identity}  ->  shared
                                         features/{session, screenShare}  ->  @protocol (src/protocol)
```

- Only `session/` and `screenShare/` own a socket and import `@protocol`. The rest gets wire types, typed senders and limits through the session barrel.
- The HTTP bodies are `@protocol/http`. Any feature that calls a route imports them, `shared/` and views do not.

- `shared/` imports nothing from features or views.
- A feature imports lower features' barrels and `shared/`. Features on the same layer never import each other (`voice` and `screenShare`, `admin` and `join`). `session` and `identity` form the base layer and import `shared/` only. `join` and `room` never import each other either: what they share comes down through `features/session` or `shared/`, or is wired in `views/`.
- Inside `features/room/` the sub-features are one layer, have no barrels and never import each other. Only `shell/` and the room root compose them.
- Inside `features/admin/` the folders form layers, bottom up: `core/` (session and feedback stores, api, formatting, `adminSiblings.ts`), `ui/` (layout-agnostic building blocks), then `settings/` and `events/`, then the pages (`dashboard/`, `gateway/`, `web/`, `users/`, `diagnostics/`), then `shell/`. A folder imports only lower layers and never a peer, so no page imports another. Tests may cross the layers. `settings/` holds the settings store, document and field components that `gateway/` and `web/` both use, `events/` the event log that the dashboard and diagnostics show. Each page holds its page, cards and store. `shell/` composes them: the route table, the console frame, the sign-in screens and `adminStores.ts`, which wires the stores to each other.
- `features/room/useRoomSession.ts` is the only place that wires several features together. It resets the stores, wires the late-bound callbacks of session, voice and screen share, and returns six groups (`session`, `roster`, `chat`, `audio`, `screenShare`, `actions`). Composables take only the group they need. `useRoomContext.ts` provides and injects it.
- Every import in `web/src` uses the `@/` alias, which `check:imports` enforces. Another feature is imported through its barrel (`@/features/session`), a file in the same feature by its own `@/` path.
- Stores hold only reactive state the UI reads: `sessionStore` in `session/`, `voiceAudioStore` in `voice/stores/`, `screenShareStore` in `screenShare/stores/`, `joinFormStore` in `join/stores/`, `adminStores` in `admin/`. Admin stores never import each other, they reach each other through `adminSiblings.ts`. The session and feedback stores are the base every other admin store imports.

### Naming

| Thing         | Convention                                | Example                          |
| ------------- | ----------------------------------------- | -------------------------------- |
| Vue component | `PascalCase.vue`                          | `MemberRow.vue`                  |
| Folder        | camelCase                                 | `screenShare/`, `audioSettings/` |
| Composable    | `useThing.ts` exporting `useThing`        | `useChat.ts`                     |
| Store         | `thingStore.ts` exporting `useThingStore` | `voiceAudioStore.ts`             |
| Types, API    | `thingTypes.ts`, `thingApi.ts`            |                                  |
| Other module  | `camelCase.ts` named for the topic        | `messageRouter.ts`               |
| Test          | `name.test.ts` or `name.aspect.test.ts`   | `useRoomSession.reset.test.ts`   |

### Where a new file goes

1. A design-system atom with no app knowledge: `shared/ui/`.
2. It knows one feature's data or copy: that feature. New strings go in that feature's `i18n/` module (see [translations.md](translations.md)).
3. Used by two or more features and knows neither: `shared/`, or `features/session/` when it is gateway or roster state.
4. A pure function with no Vue and no I/O: `shared/lib/<topic>` or the feature's own file.
5. It touches `window`, `localStorage` or `fetch`: `shared/services/` or `<feature>Api.ts`.
6. Nothing fits: add a feature with `npm run new:feature -- <name> --layer feature|base`, which also places it in `scripts/architecture.json`. Never add a `misc` file.

A feature folder past about ten files gets sub-folders by sub-feature, or by role inside `voice/`, never by kind at the top of a feature.

### Styling and components

- Tailwind CSS v4 through `@tailwindcss/vite`. Tokens live in `web/src/shared/styles/tokens.css`; the default Tailwind palette is removed. Only semantic names exist: `surface-0/1/2`, `fg`, `fg-muted`, `line`, `line-strong`, `accent`, `accent-fg`, `success`, `warning`, `danger` with `-soft` tints, `scrim`, plus the fixed `media-*` and `brand-*` colors. Themes swap the values, so there are no `dark:` variants.
- A literal color exists only in `tokens.css`, and nothing outside it reads `var(--theme-*)` (the private theme layer).
- No `<style>` block in any `.vue` file. A rule no utility can express goes to `shared/styles/main.css` or a `cva` file, with a comment saying why.
- Font sizes, radii, shadows, z-indexes and breakpoints come from the `@theme` tokens (`text-caption`, `rounded-lg`, `shadow-lg`, `max-compact:`). Arbitrary values are only for layout dimensions and are counted by a ratchet that only shrinks.
- New UI goes into `web/src/shared/ui/<name>/`: a Vue component, a `cva` variants file merged with `cn()`, and an `index.ts` barrel. Behavior and accessibility come from reka-ui. Parts that share a context live in one family folder (`menu/`, `tabs/`, `field/`). Files used by several `ui/` folders go in `ui/shared/`. Import from the barrel, never from a file inside another folder. Show new components in the dev gallery (`views/gallery/`).
- No raw `<button>`, `<input>`, `<select>`, `<textarea>`, `<dialog>` or hand-made `role="tab|dialog|switch|status"` outside `shared/ui/`. A `class=` on a library component may position it, never restyle it: add a variant to the component instead. The allowlist, with a reason per entry, is `web/scripts/raw-controls-budget.json`.
- Every touch target is 44 px on a phone or touch screen.

## Gateway (`src/`)

```
src/
  index.ts  relay.ts          # composition roots (dist/index.js and dist/relay.js are the deploy paths)
  lib/
    teamspeak/                # own TeamSpeak client, public API in index.ts
    opus/                     # Opus codec built from libopus to WebAssembly, public API in index.ts
  protocol/                   # the browser protocol: socket and audio frames, commands, codes, limits, ICE servers, the HTTP routes in http/; the web compiles it as @protocol
  shared/                     # constants, brand, teamSpeakTarget, typeGuards, tokenBucket, peerWindowCounter, rasterImage, payloadChecks: pure helpers with no imports from the gateway
  config/                     # env (all settings from .env), databasePath, and the shapes and defaults of the admin-set policies
  infra/
    persistence/              # database, migrations and the schema of a new database, one repository per table group
    http/                     # client IP, same-origin checks and cookie reading
    logging/                  # the logger and its rotating file
    security/                 # master secret, secret crypto, admin password, open-target policy
  modules/                    # each imported only through its index.ts
    relay/  teamspeak/  identity/  linkPreview/  join/
    screenShare/              # protocol, hub, publish, native streams, types
    room/                     # the room commands behind the session port: chat/ (messages, poke, link preview, their listeners), moderation/ (kick, ban, groups, moving a member), channels/ (create, edit, move, delete, switch)
    voice/                    # voiceBridge, voiceTypes, voiceOpus, selfActivity, iceInfo, flowTimes, whisper
      admission/ session/ directory/ messages/ audio/ webrtc/
      bridge/                 # holds only the voiceBridge tests
    admin/                    # router, routes/, diagnostics/, service, invites, servers, settings, sessions, sign-in and its rate limit, audit and connection records, site copy
  transport/
    http/                     # Express and HTTPS, security headers, the public, join and identity routes and their admission gate (routes/), mounts the voice bridge and the admin router
    cli/                      # command-line entry points (admin password reset)
```

### Layers

```
index/relay  ->  transport  ->  modules  ->  infra  ->  config  ->  shared  ->  protocol
                                  modules/teamspeak  ->  lib/teamspeak
                                  modules/voice/voiceOpus.ts  ->  lib/opus
```

- `protocol/` imports nothing outside itself, no npm package and no `node:*`, because the web compiles it too.

- `lib/` holds self-contained libraries that could become npm packages. A `lib/` folder imports nothing else from `src/`. `lib/teamspeak` uses `node:*` and `@noble/curves` only, and only `modules/teamspeak` imports it, through its `index.ts`. Each library has its own rules in its `AGENTS.md`, and `npm run test:lib-extraction` type-checks and tests each one in a folder of its own with only the packages it may use. Its `index.exports.test.ts` pins its public API.
- Inside `lib/teamspeak/` the order is `errors < wire < crypto < transport < handshake < command < session < client < testing`: a folder imports only folders to its left, so only tests import the harness in `testing/`. `discovery/` and `fileTransfer/` import `errors` and `wire` only, and only `client/` imports them.
- Inside `modules/` the order is `relay < teamspeak < identity < linkPreview < join < screenShare < room < voice < admin`: a module imports only modules to its left, through their `index.ts`.
- A new folder in `src/`, `lib/`, `lib/teamspeak/` or `modules/` needs a place in the lists of `scripts/architecture.json`. `check:gateway-deps` fails and names the list until it has one. `npm run new:module -- <name> --after <module>` makes a module and places it.
- `screenShare` never imports `voice`. `voice/audio/` and `voice/webrtc/` never import each other. `voice/session/` never imports `voice/messages/`.
- `voice/directory/` is a leaf: it imports no other voice subfolder. No voice subfolder imports `voiceBridge.ts`; the bridge assembles them, not the reverse.
- `infra/`, `config/` and `shared/` import no module; type imports count too.
- Only `index.ts` and `relay.ts` import `transport/`, and `transport/` never imports them.
- `index.ts` builds what the web server runs on (the voice bridge, the join service, the limiters, the admin router) and passes it in, so `transport/` wires routes and constructs no domain object. A module still builds its own internals, as the voice bridge does with its screen-share hub. A test builds the same parts in `test/support/gatewayParts.ts`, which is where it swaps a limiter.
- `voiceBridge.ts` holds the `WebSocketServer`, the heartbeat, shutdown and hooks. `admission/` admits a connection: it builds the per-connection `VoiceConnection` context and registers the listeners in a fixed order before `connect()`, because `clientEnter` and `clientLeave` fire during the handshake. Gateway state is plain TypeScript; there is no Pinia on the gateway.
- `lib/opus` is the Opus codec, built from upstream libopus to WebAssembly (`node:*` and itself only). Only `modules/voice/voiceOpus.ts` imports it, through its `index.ts`, and re-exports it.

Gateway files are camelCase and carry the module prefix only when the name would otherwise be too generic (`voiceCommands.ts`, not `commands.ts`, but `admission.ts`). Files with `TeamSpeak` in their name keep it. Tests are `name.aspect.test.ts` beside the file; cross-cutting tests live in `test/`, their helpers in `test/support/`. Browser specs are `name.aspect.spec.ts` in `e2e/`, camelCase like everything else, with their steps in `e2e/support/`.

### How many sessions one gateway carries

All audio work runs on one event loop. With WebSocket audio the session cap (`MAX_ACTIVE_SESSIONS`) is reached first. With WebRTC the gateway mixes and encodes audio for every session, so the loop can fall behind well below the cap, at a few dozen sessions even on a fast desktop CPU. Measure your own hardware with `scripts/bench-voice-sessions.ts`.

## Browser protocol (`src/protocol/`)

Gateway and web ship in the same image, so the declared type is the contract between them, and both compilers check it.

| File                                                                                                | Holds                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `connectionFrames.ts`, `rosterFrames.ts`, `chatFrames.ts`, `mediaFrames.ts`, `screenShareFrames.ts` | gateway to browser frames, by area                                                                                                                                                                                            |
| `serverFrame.ts`                                                                                    | `ServerFrame`, the union of all of them, `FrameOf<type>` and `SendFrame`                                                                                                                                                      |
| `clientCommands.ts`                                                                                 | `ClientCommandPayloads`, the payload of every command the browser sends, and the WebRTC frames                                                                                                                                |
| `screenShareMessages.ts`                                                                            | browser to gateway screen share messages                                                                                                                                                                                      |
| `protocolCodes.ts`                                                                                  | the message code catalog and the code lists the browser translates                                                                                                                                                            |
| `closeCodes.ts`, `protocolLimits.ts`                                                                | WebSocket close codes and reasons, text and name limits, 32 bit integer limits                                                                                                                                                |
| `audioFrames.ts`                                                                                    | the binary audio frames, both directions, and which codec is stereo                                                                                                                                                           |
| `iceServers.ts`                                                                                     | the ICE servers of a screen share: the default list and the limits a configured list is cut to                                                                                                                                |
| `http/`                                                                                             | the HTTP routes: where they are (`paths.ts`), their bodies, the admin refusal codes and event names, the settings and invite limits (`settingsLimits.ts`), the default welcome texts (`welcomeTexts.ts`), a barrel of its own |
| `protocolVersion.ts`                                                                                | `PROTOCOL_VERSION`, a fingerprint of everything above                                                                                                                                                                         |

Each direction has one way out and one way in:

- The gateway sends through `send(frame: ServerFrame)`, so every frame literal is checked.
- The gateway receives commands through `parseClientCommand`, whose check map must cover every `ClientCommandType`. A handler gets the command narrowed to its type.
- The web sends through `sendCmd`, `sendCommandAndWait` and `request`, typed by `ClientCommandPayloads`, and screen share messages as `ScreenShareMessage`.
- The web receives through `createMessageRouter`. The handler maps together must cover every `ServerFrameType`, or the call does not compile. Each map is declared with `satisfies MessageHandlers` so it keeps its own keys.

The browser names `PROTOCOL_VERSION` when it opens `/ws/voice`. The gateway closes a socket with another version with `PROTOCOL_MISMATCH` before it spends the ticket or reaches TeamSpeak, and the page reloads once to get the build that matches. `test/protocolVersion.test.ts` computes the version from the declarations without their comments and names the new value when it changed.

An HTTP route declares its path in `http/paths.ts` and its bodies in `http/`. The gateway registers the route from that path and the web calls it from there; admin paths are listed below `ADMIN_API`, the way the admin router registers them, and `adminUrl` builds the full address. The gateway types the handler's `response` with the response body, so every `response.json` in it is checked, refusals included, and reads the request body as `UntrustedBody<Request>`: the declared fields, each still checked, because anybody can send one. The web sends with `satisfies` and reads the response as declared. Only a failed response is read with care, because a proxy in front of a gateway that is down answers with a body of its own.

An admin refusal carries a code from `ADMIN_REFUSAL_CODES` (`http/adminCodes.ts`). The gateway cannot raise a code the list lacks, a test fails for a listed code it never raises, and the console's text map (`adminErrorKeys.ts`) needs an entry for every code, so a new code does not compile until it has a text. The texts live in `features/admin/core/i18n/`.

The web does not validate frames at runtime. It keeps the clamps on data that starts at TeamSpeak (names, texts, avatar and list sizes) and drops checks that only repeat the type. The steps to add a frame or command are in [protocol.md](protocol.md).

## Gates

`npm run check` runs every one of them, and `npm run build` runs `check` before it compiles. CI runs `check` once, in the `verify` job. The other jobs and the Docker build only compile (`compile:web`, `compile:gateway`). Each gate also runs alone by name, the web ones with `npm --prefix web run`. `npm run check:fast` is the quick subset for while you edit: the size, names and layer gates of both sides and ESLint on the changed files.

| Script                     | Gates                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:gateway`    | `check:gateway-types` (tests type-check too), `check:e2e-types` (Playwright strips types, so nothing else checks `e2e/`), `check:gateway-size` (size budget `scripts/budget/size-policy.json`, covers `src/`, `test/` and `e2e/`), `check:gateway-names` (the same folders, `.ts` files only in `e2e/`), `check:gateway-deps` (layers and module order, every folder placed in a layer list), `check:gateway-literals` |
| `npm run check:web`        | `check:types` (`vue-tsc`), `check:styles`, `check:scoped-style`, `check:tokens`, `check:raw-controls`, `check:i18n`, `check:i18n-literals`, `check:i18n-keys`, `check:deps` (layers, every feature and admin folder placed in a layer list), `check:names`, `check:imports` (`@/` instead of `./` or `../`), `check:file-size` (size budget `scripts/budget/size-policy.json`, covers `web/src/`)                      |
| `npm run check:agent-docs` | every file, link and npm script named in an `AGENTS.md` exists, and every link in `README.md`, `CONTRIBUTING.md` and `docs/` finds its file and heading                                                                                                                                                                                                                                                                |
| `npm run check:dead-code`  | `knip` finds no unused file, export or dependency in either package (`knip.json`)                                                                                                                                                                                                                                                                                                                                      |

Comments, test names and docs say why, not when. They carry no plan, step or finding ids.
