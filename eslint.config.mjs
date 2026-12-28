// Lint for the gateway (src, test, scripts), the web app (web/src) and the e2e specs.
// Type-aware rules read each area's own tsconfig. Layout belongs to Prettier, the project rules to the check:* scripts.
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import vue from "eslint-plugin-vue";
import importX from "eslint-plugin-import-x";
import prettier from "eslint-config-prettier";

const root = fileURLToPath(new URL(".", import.meta.url));

const promiseRules = {
  "@typescript-eslint/no-floating-promises": "error",
  "@typescript-eslint/no-misused-promises": "error",
  "@typescript-eslint/await-thenable": "error",
};

const testFiles = ["**/*.test.ts", "test/**", "e2e/**", "src/lib/*/testing/**", "web/src/testSetup.ts", "web/src/testSupport/**"];

const area = (files, project, extra = {}) => ({
  files,
  languageOptions: { parserOptions: { project, tsconfigRootDir: root, extraFileExtensions: [".vue"] } },
  rules: { ...promiseRules, ...extra },
});

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "coverage/**",
      "test-results/**",
      "data/**",
      "web/public/**",
      ".snapshots/**",
      ".local/**",
      "src/lib/opus/opusGlue.mjs",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs["flat/recommended"],
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  { files: ["src/**", "test/**", "scripts/**", "*.ts", "*.mjs"], languageOptions: { globals: globals.node } },
  { files: ["web/src/**"], languageOptions: { globals: globals.browser } },
  area(["src/**/*.ts", "test/**/*.ts", "scripts/**/*.ts", "vitest.config.ts"], "./tsconfig.json"),
  area(["web/src/**/*.ts", "web/src/**/*.vue"], "./web/tsconfig.json"),
  area(["e2e/**/*.ts"], "./e2e/tsconfig.json"),
  prettier,
  {
    rules: {
      // Props are typed with TypeScript, and the design-system components have one-word names (Button, Field, Menu).
      "vue/require-default-prop": "off",
      "vue/multi-word-component-names": "off",
    },
  },
  {
    // Function limits for everything but tests. What was already over is counted in eslint-suppressions.json.
    ignores: testFiles,
    rules: {
      "max-lines-per-function": ["error", { max: 80, skipBlankLines: true, skipComments: true }],
      complexity: ["error", 15],
      "max-params": ["error", 5],
      "max-depth": ["error", 4],
    },
  },
  {
    // The environment is read in config/ and handed down as values, so a variable has one parser and one place in .env.example.
    files: ["src/**/*.ts"],
    ignores: [...testFiles, "src/config/**", "src/index.ts", "src/relay.ts", "src/transport/cli/**"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Read the variable in src/config/env.ts and pass the value in." },
      ],
    },
  },
  {
    // An error goes into the log as it is, so the stack and the class stay. Pino's serializer reads the Error itself.
    files: ["src/**/*.ts"],
    ignores: testFiles,
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Property[key.name='err'] > ConditionalExpression[test.operator='instanceof']",
          message: "Log the error itself as { err: error }, not its message.",
        },
      ],
    },
  },
  {
    // Barrels and translations only list things. src/index.ts wires the gateway, so it counts.
    ignores: [...testFiles, "src/*/**/index.ts", "web/src/**/index.ts", "web/src/**/i18n/**"],
    plugins: { "import-x": importX },
    rules: { "import-x/max-dependencies": ["error", { max: 20, ignoreTypeImports: true }] },
  },
  {
    files: ["**/*.vue"],
    rules: { "vue/max-lines-per-block": ["error", { script: 250, template: 200, skipBlankLines: true }] },
  },
  {
    // Same rule as `check:imports` (web/scripts/check-import-style.mjs), flagged while editing.
    files: ["web/src/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ regex: "^\\.{1,2}(/|$)", message: "Import through the @/ alias, not a ./ or ../ path." }] },
      ],
    },
  },
  {
    // `interface MessageCatalog extends Record<...> {}` is the module augmentation shape, a type alias cannot merge.
    files: ["web/src/**/i18n/index.ts", "web/src/shared/i18n/*/index.ts"],
    rules: { "@typescript-eslint/no-empty-object-type": "off" },
  },
  {
    // The dependency-cruiser configs are CommonJS, where require() is the import.
    files: ["**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    // Tests read JSON bodies and stub components in the quickest way; Playwright fixtures take an empty `{}` destructure.
    files: ["**/*.test.ts", "e2e/**/*.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "vue/one-component-per-file": "off",
      "no-empty-pattern": "off",
    },
  },
  {
    rules: {
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
);
