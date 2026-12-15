# Code quality

Formatting, size limits and dead code are all checked by machines, so reviews can be about the change itself. `npm run check:fast` runs the quickest of these while you edit, and `npm run build` runs all of them.

## Formatting and lint

`npm run format` rewrites the code with Prettier (140 columns, Tailwind class order); `npm run format:check` is the CI check. `npm run lint` (ESLint with typescript-eslint and eslint-plugin-vue, including the unawaited-promise rules) must be clean too; `npm run lint:fix` applies the safe fixes.

## File size

`check:gateway-size` and `check:file-size` (both run by `check`) count code lines, so blank and comment lines are free. The limits are in `scripts/budget/size-policy.json`. No file goes over the hard limit of 400 (600 for translation files and fixtures). The files in its `budget` are over the soft limit (250, tests 300) and may shrink but not grow, and no other file may cross it.

- When a check fails, move one cohesive concern into its own file. Don't split by line count and don't raise the budget.
- After shrinking a listed file, lower its entry with `npm run check:gateway-size -- --update` or `npm --prefix web run check:file-size -- --update`.

`scripts/budget/edit-hook.ts` says the same right after an edit: nothing within the soft limit, a hint above it, and exit code 2 above the hard limit. It takes file paths as arguments, or a Claude Code tool call on stdin. To have Claude Code run it, put this in your own `.claude/settings.local.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write|mcp__(serena|phpstorm|webstorm|pycharm|idea)__.*",
        "hooks": [
          { "type": "command", "command": "cd \"$CLAUDE_PROJECT_DIR\" && node --import tsx scripts/budget/edit-hook.ts", "timeout": 30 }
        ]
      }
    ]
  }
}
```

## Function limits

`npm run lint` also limits the shape of code outside tests:

| Limit                                                                     | At most                          |
| ------------------------------------------------------------------------- | -------------------------------- |
| Lines per function, blank and comment lines free                          | 80                               |
| Complexity of a function                                                  | 15                               |
| Parameters, pass an options object beyond that                            | 5                                |
| Nesting depth                                                             | 4                                |
| Modules a file imports, type-only imports, barrels and translations aside | 20                               |
| Lines of a `.vue` block                                                   | `<script>` 250, `<template>` 200 |

What was already over is counted in `eslint-suppressions.json`, per file and rule. One more violation fails lint. Because it is only a count, a listed function could still grow, so extract from it before you add to it.

- After fixing a violation, run `npx eslint --prune-suppressions <file>`. Lint fails until the count is lowered.
- After moving a file that is listed in `eslint-suppressions.json`, rename its key there.

## Dead code

`npm run check:dead-code` runs `knip` over both packages and fails on any unused file, export or dependency. There is no budget: delete what it reports. A file that is run by hand, loaded by URL or is the public API of a `lib/` needs an `entry` in `knip.json`, because nothing imports it. Code that only its own tests use is not reported.

## Budgets only tighten

Many limits here come with a list of the places that were already over the limit when it was introduced. That list is a ratchet, like the tool that turns only one way. Entries can be removed and numbers can go down, but they never go up. The ratchets are the size policy, the token, raw control and literal budgets, the list of dynamic i18n call sites, the known a11y violations and the ESLint suppressions. CI's `verify` job fails a pull request that raises a number or adds an entry in one of them. An entry may move with a renamed file. Run `npm run check:budget-tamper` for the same check against `origin/master`.

Loosening one is a maintainer's decision: put the `budget-change` label on the pull request and the reason in its body. AI agents ask for the label and never set it.
