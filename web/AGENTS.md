# Web app rules

Adds to the root [AGENTS.md](../AGENTS.md). Vue 3, Pinia, Tailwind CSS v4, reka-ui. Full rules in [docs/architecture.md](../docs/architecture.md). Run commands from the repository root.

## Layers

- `views` compose features and own no logic. Then `features/room`, then `features/{voice,screenShare,join,admin,demo}`, then `features/{session,identity}`, then `shared`.
- Features on one layer never import each other. Inside `src/features/room/` only `src/features/room/shell/` and the room root compose the sub-features. Inside `src/features/admin/` pages never import each other.
- `src/features/room/useRoomSession.ts` is the only place that wires several features together.
- Only `src/features/session/` and `src/features/screenShare/` import `@protocol`. Other code gets wire types and limits from the session barrel. `@protocol/http` belongs to the feature that calls the route.
- Import through `@/`, never `./` or `../`.

## Reuse before building

| Need | Use |
|---|---|
| Buttons, dialogs, menus, fields and other controls | `src/shared/ui/` |
| Telling the user something in the room (toast, banner, dialog) | `src/features/room/shell/roomNotify.ts` |
| A context menu | `src/features/room/contextMenuApi.ts`, new kinds are listed there and in `src/features/room/contextMenu/menuKinds.ts` |

## Design system

- A new component goes in `src/shared/ui/<name>/` with a `.vue` file, a `cva` variants file and an `index.ts`. Behaviour and accessibility come from reka-ui. Show it in `src/views/gallery/`.
- No raw `<button>`, `<input>`, `<select>`, `<textarea>` or `<dialog>` outside `shared/ui`. A `class` on a library component positions it and never restyles it, add a variant instead.
- No `<style>` blocks. Semantic colour tokens only, from `src/shared/styles/tokens.css`. No `dark:` variants.
- Every touch target is 44 px on a phone or touch screen.

## State

- Stores hold only what the UI reads.
- Audio nodes, decoders, timers, PCM buffers, peers and sockets stay in closures, never in Pinia or a `ref`.

## Text

- Every visible string is an i18n key, present in every language of `src/features/<feature>/i18n/`.
- Stores and composables hold a `LocalizedText`, not a rendered sentence.
- TeamSpeak text (nicknames, channel names, chat) is shown as it is and never enters a catalog.
- How to add keys and languages: [CONTRIBUTING.md](../CONTRIBUTING.md#translations-i18n).

## Checks

`npm run check:web` runs every web gate. A refactor must not change a pixel, and the visual job in CI proves it, so never add `visual-change` to one.
