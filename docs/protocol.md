# Browser protocol changes

The browser and the gateway talk over one WebSocket. A **frame** is a message the gateway sends to the browser, a **command** is a message the browser sends to the gateway, and a **message code** is a stable name the gateway sends instead of a sentence, so the browser can show the text in the user's language. This page shows how to add each one. What the protocol is and why it looks the way it does is in [architecture.md](architecture.md#browser-protocol-srcprotocol).

## Add a frame or a command

Everything on the WebSocket is declared in `src/protocol`, and both sides compile it. That means you can't forget a step, because the compilers lead you through the rest. Changing the protocol also changes `PROTOCOL_VERSION` and reloads every open browser, so ask a maintainer first.

1. **Declare it.** A frame the gateway sends goes into the area union in `src/protocol/*Frames.ts`. A command the browser sends gets its payload in `ClientCommandPayloads` (`clientCommands.ts`). Fields the gateway always sends are required. Then set `PROTOCOL_VERSION` to the value `test/protocolVersion.test.ts` names, so pages cached from the old build reload.
2. **Send it.** The gateway sends a frame with `send({ type, ... })`. A new command needs its check in `CHECKS` (`voiceProtocol.ts`) and a valid payload in `VALID` (`voiceProtocol.test.ts`), or the gateway does not compile. The web sends it with `sendCmd` or `sendCommandAndWait`.
3. **Handle it.** A new frame needs a handler in one of the web's `MessageHandlers` maps, or `createMessageRouter` does not compile. A new command needs a branch in `handleCommand` (`voiceCommands.ts`), which answers with `commandCompleted`, `error` or a frame of its own.

Add a row to the wire-text tests in `test/wireText.*.test.ts` when the frame carries text the browser shows.

## Add a gateway message code

1. Add the code and its param names to the group in `src/protocol/protocolCodes.ts` that answers it (protocol, operation, screen share or link preview). Params are strings or numbers; cap error detail the way `safeClientErrorDetail` does.
2. Send it in a frame (`sendProtocolError`, `classifyOperationError`, `failureFrame` for screen share, `addServerEvent`). The frames take catalog codes only, so a code that is missing there does not compile. `message` is one English sentence per code; the variable part goes in `params`.
3. Add a row to the wire-text golden tests in `test/wireText.*.test.ts`.
4. Add `err_<CODE>` to the owning web module (`session`, `screenShare`, ...) in **all** languages. `check:i18n-keys` and `errorCodes.completeness.test.ts` fail until you do.

A new server event kind needs the same: `kind` and `params` on the wire, an `event_<kind>` key, and a case in `useChat.eventText`. Hot-path audio modules emit `{ code, params }` through callbacks and never call `t()`.
