import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const INDEX = fileURLToPath(new URL("./index.ts", import.meta.url));

// What the barrel exports, split into runtime values and type-only names.
function barrelExports(file: string): { values: string[]; types: string[] } {
  // Only the names matter, so the program leaves out the standard library and nobody reads its type errors.
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    noLib: true,
    types: [],
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  const barrel = source && checker.getSymbolAtLocation(source);
  if (!barrel) throw new Error(`${file} is not a module`);
  const values: string[] = [];
  const types: string[] = [];
  for (const symbol of checker.getExportsOfModule(barrel)) {
    const typeOnly = symbol.declarations?.some((node) => ts.isTypeOnlyImportOrExportDeclaration(node)) ?? false;
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    if (!typeOnly && target.flags & ts.SymbolFlags.Value) values.push(symbol.name);
    else types.push(symbol.name);
  }
  const byName = (a: string, b: string) => a.localeCompare(b, "en");
  values.sort(byName);
  types.sort(byName);
  return { values, types };
}

describe("public API", () => {
  // The package API. A change to these lists adds to it or breaks its users, so make it on purpose.
  it("exports exactly these names", () => {
    expect(barrelExports(INDEX)).toEqual({ values: ["createOpusCodec"], types: ["OpusCodec"] });
  });
});
