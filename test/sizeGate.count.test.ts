import { describe, expect, it } from "vitest";
import { fileShape } from "../scripts/budget/codeLines.js";

const count = (text: string, path = "a.ts"): number => fileShape(path, text).codeLines;

describe("code line counting", () => {
  it("skips blank and comment-only lines", () => {
    expect(count("// a\n\n/**\n * doc\n */\nexport const a = 1;\n/* b\n\n c */\n")).toBe(1);
  });

  it("counts code sharing a line with a comment", () => {
    expect(count("/* a */ const a = 1;\nconst b = 2; // b\n/* c\n*/ const c = 3;\n")).toBe(3);
  });

  it("does not read comment markers inside strings, URLs or regexes", () => {
    expect(count('const a = "//x";\nconst b = "https://x/*";\nconst c = /\\/*/;\n')).toBe(3);
  });

  it("counts every line of a multiline template literal", () => {
    expect(count("const a = `\n// not a comment\n${1}\n`;\n")).toBe(4);
  });

  it("counts script and template of a vue file, not styles or template comments", () => {
    const vue = [
      '<script setup lang="ts">',
      "// note",
      "const a = 1;",
      "</script>",
      "",
      "<template>",
      "  <!-- note",
      "       more -->",
      "  <p>{{ a }}</p>",
      "</template>",
      "",
      "<style scoped>",
      "p { color: red; }",
      "</style>",
    ].join("\n");
    expect(count(vue, "a.vue")).toBe(6);
  });

  it("reports imports and function sizes", () => {
    const shape = fileShape("a.ts", 'import { x } from "y";\nconst f = () => {\n  // c\n  x();\n};\n');
    expect(shape.imports).toBe(1);
    expect(shape.functions).toEqual([{ name: "f", lines: 3 }]);
  });
});
