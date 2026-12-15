# 0001 Gateway modules import each other in one fixed order

Status: accepted

Voice and screen share both need the TeamSpeak connection, and the admin console sits on top of everything. If any module could import any other, they would get tangled and a change in one would have unclear effects on the rest.

So the modules in `src/modules/` have one order, `relay`, `teamspeak`, `identity`, `linkPreview`, `join`, `screenShare`, `voice`, `admin`. A module imports only modules before it in that list, and only through their `index.ts`. The layers around them (`transport`, `modules`, `infra`, `config`, `shared`, `protocol`) work the same way, and so do the folders inside `lib/teamspeak/` and `modules/voice/`. The lists live in `scripts/architecture.json` and `check:gateway-deps` fails when an import points the wrong way or a folder is missing from them.

When something early in the order has to call something later, it gets a callback that is set after startup instead of an import. Audio code on the hot path keeps its state in plain closures, not in Pinia or a `ref`.

What this gives us is that a module can be read, tested and deleted without looking at the ones after it. What it costs is that late-bound callbacks are harder to follow than an import, and that a new module has to be placed in the order (`npm run new:module -- <name> --after <module>` does it).

Principle 7 in `architecture.md` still says "modules do not import each other". That is not what the code does, and the sentence needs rewording.
