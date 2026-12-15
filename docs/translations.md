# Translations (i18n)

SkySpeak ships English (`en`, default and fallback) and German (`de`). A language is a set of files, one `<code>.ts` per i18n folder, so adding one needs no list, switcher or config edit. Adding a new message code the gateway can send is in [protocol.md](protocol.md#add-a-gateway-message-code).

## How text works

```
gateway --{ code, params?, message (English, logs only) }--> browser --t("err_<CODE>", params)--> text in the user's language
```

- **The gateway never translates.** It sends a stable `code` plus optional `params`. Its `message` is English and only for logs. The browser renders the matching `err_<CODE>` key.
- **Stores and composables hold a `LocalizedText`** (`text(key, params)`, from `web/src/shared/i18n/localizedText.ts`), never a rendered sentence, so a language switch updates text already on screen. Errors thrown inside composables are `LocalizedError`s (a `LocalizedText` plus a `code`); catch sites use `errorText(error, fallback)`. Components call `t('key', { name })`. Both accept only a known key (`MessageKey`, derived from the `en` files), so a typo is a compile error.
- **One key per sentence, one module per key, every language complete.** Keys are flat (`t('close')`), placeholders are `{{name}}`, and the set of placeholders must be the same in every language.
- **Dates, numbers, units, durations and lists** go through `useFormat()` (`Intl`; `date`, `time`, `dateTime`, `number`, `percent`, `unit`, `duration`, `list`, `relative`), never string building such as `"3 " + "minutes"`. There is no plural helper: counts are phrased neutrally (`Members: 3`).
- **TeamSpeak-originated text** (channel and nickname, chat text, kick reasons) is user data and is shown raw. It never enters a catalog.
- **Admin-authored content** (the welcome text) is stored per language in the database, not in the i18n files. It lives in the `welcome_texts` table. Defaults live in `src/modules/admin/siteCopy.ts`; a language without one falls back to `en`.
- **Everything internal is English**: code, comments, logs, tests and docs. Text in other languages lives in the translation files. Test input in another script is written as `\u` escapes. The few lines of real text in another language outside them, such as the German default welcome text, are counted in the literal budgets (see Checks).

Strings live in `web/src/features/<feature>/i18n/{en,de}.ts` and `web/src/shared/i18n/common/`. The modules are `common`, `join`, `room`, `chat` (`room/chat`), `session`, `screenShare`, `voice`, `admin` and `demo`.

## Add a language

1. Scaffold it:

   ```bash
   npm run i18n:create fr          # or pt-BR, es, ...
   ```

   This writes `<code>.ts` in every i18n folder. Each file holds every key of the matching `en.ts`, same order and comments, with the English text as placeholder values. `web/src/shared/i18n/common/<code>.ts` also gets a `meta` export:

   ```ts
   export const meta = { endonym: "Français", tag: "fr", intl: "fr-FR", flag: "🇫🇷" };
   ```

   `endonym` is the language's name in itself, `tag` goes into `<html lang>`, `intl` is the `Intl` locale. The script guesses them from the code, so check the flag in particular. Override with `npm run i18n:create fr -- --endonym "Français" --intl fr-FR --flag 🇫🇷`, or preview with `-- --dry-run`. The script refuses to overwrite an existing language.

2. Translate the values in place in all the new files.
   - Copy every `{{placeholder}}` exactly. It may move within the sentence.
   - Follow the English string's punctuation per key.
   - Leave `TeamSpeak`, `SkySpeak`, `WebRTC`, `WebSocket`, `Opus`, `RNNoise` and acronyms such as `VOX` untranslated.
   - Pick one word per concept and use it everywhere (channel, member, whisper, poke, away, mute, identity, relay, screen share, kick, ban, ...). Look at how `de` does it.
   - Write only in the language's own script, the one `Intl` gives as usual for its code (Cyrillic for `ru`, Han and kana for `ja`). A script subtag picks another one (`sr-Latn`). Every language may also use Latin, for names such as TeamSpeak. The parity test and the language matrix reject any other script (`web/src/shared/i18n/languageScripts.ts`).

3. Words that really are identical to English (brand names, loanwords) go in the `SAME_AS_ENGLISH` set in `web/src/shared/i18n/keyParity.test.ts`, as `module.key`. Each entry needs a reason in review.

4. Optional: add a welcome-text default for the language in `src/modules/admin/siteCopy.ts`.

5. Run the gates:

   ```bash
   npm --prefix web run check:i18n
   npm test
   ```

   `keyParity.test.ts` fails for every value that still equals its English text. Expect that while a language is half translated; it should be green before the PR is merged.

6. Have a native speaker review the result.

Nothing else is edited: each module's `index.ts` globs its folder, and `web/src/shared/i18n/languages.ts` lists a language once every folder has its file and a `meta`. The switcher, `<html lang>`, the `Intl` locale, browser language detection, the admin welcome-language select and the parity checks all read that list.

## Add or change a string

1. Pick the module of the feature that uses the string. A key lives in exactly one module. Move it to `common` only if it is word-for-word identical in all languages and used by two or more views.
2. Add it to **every** language file of that folder, with the same `{{placeholders}}`.
3. Use it with `t('key', { name })` in a template or script, or `text('key', params)` when a store or composable must hold it.
4. Keys built at runtime go through a typed builder returning `MessageKey` and are listed in `web/scripts/i18n-dynamic-keys.json`.
5. A key family with no owner gets a new `features/<name>/i18n/` folder: one file per language (copy the `satisfies Record<string, string>` and `MessageCatalog` block of an existing folder) and an `index.ts` that globs the folder. Nothing registers it, `useI18n` picks up every i18n folder with an `index.ts`.

Wording changes to an existing `en` or `de` string are separate commits titled `copy(i18n): ...` with the reason.

Key families: `err_<CODE>` (a gateway code, the key is derived from it), `joinErr_<CODE>` and `opErr_<CODE>` (the same code with a different sentence in the join and command context), `adminErr_<CODE>` (admin API codes), `event_<kind>` (server events).

## Checks

| Command                                    | Checks                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm --prefix web run check:i18n`          | every language file exists in every folder, every key in every language, no duplicate declarations                                                                  |
| `npm --prefix web run check:i18n-keys`     | every used key exists, every `err_*` has a gateway code and vice versa, dynamic keys are pinned, unused keys fail                                                   |
| `npm --prefix web run check:i18n-literals` | no text outside English in `web/src` (tests included, language files excluded) and `web/scripts`, and no hard-coded user-visible text outside i18n files            |
| `npm run check:gateway-literals`           | no text outside English in `src/`, `test/`, `e2e/`, `scripts/`                                                                                                      |
| `npm test`                                 | `keyParity.test.ts` (same keys and placeholders per language, each language only in its own scripts, no untranslated value unless allowlisted), `languages.test.ts` |
| `npm run test:e2e`                         | `language.matrix.spec.ts` loads the main pages in every discovered language (build the web app first)                                                               |

The first four run inside the `build` scripts.
