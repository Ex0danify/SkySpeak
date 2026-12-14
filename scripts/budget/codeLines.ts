// Code lines are lines holding at least one token, so blank and comment-only lines are free.
import ts from "typescript";

export interface FunctionSize {
  name: string;
  lines: number;
}

export interface FileShape {
  codeLines: number;
  imports: number;
  functions: FunctionSize[];
}

const SCRIPT_BLOCK = /^<script\b[^>]*>\r?\n([\s\S]*?)^<\/script>/gm;
const STYLE_BLOCK = /^<style\b[\s\S]*?^<\/style>/gm;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;

const lineCount = (text: string): number => text.split("\n").length - 1;

// Keeps line numbers stable while removing what must not count.
const blank = (match: string): string => "\n".repeat(lineCount(match));

function isJsDoc(node: ts.Node): boolean {
  return node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;
}

function tokenLines(source: ts.SourceFile): Set<number> {
  const lines = new Set<number>();
  const visit = (node: ts.Node): void => {
    if (isJsDoc(node)) return;
    const children = node.getChildren(source);
    if (children.length > 0) {
      for (const child of children) visit(child);
      return;
    }
    const start = node.getStart(source);
    if (start === node.getEnd()) return;
    const last = source.getLineAndCharacterOfPosition(node.getEnd()).line;
    for (let line = source.getLineAndCharacterOfPosition(start).line; line <= last; line++) lines.add(line);
  };
  visit(source);
  return lines;
}

function functionName(node: ts.FunctionLikeDeclaration): string {
  if (node.name) return node.name.getText();
  if (ts.isConstructorDeclaration(node)) return "constructor";
  const parent = node.parent;
  if (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) {
    return parent.name.getText();
  }
  return "(anonymous)";
}

function scriptShape(code: string): FileShape {
  const source = ts.createSourceFile("shape.ts", code, ts.ScriptTarget.Latest, true);
  const lines = tokenLines(source);
  const lineOf = (position: number): number => source.getLineAndCharacterOfPosition(position).line;
  const functions: FunctionSize[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) && "body" in node && node.body) {
      const first = lineOf(node.getStart(source));
      const last = lineOf(node.getEnd());
      let size = 0;
      for (let line = first; line <= last; line++) if (lines.has(line)) size++;
      functions.push({ name: functionName(node as ts.FunctionLikeDeclaration), lines: size });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { codeLines: lines.size, imports: source.statements.filter(ts.isImportDeclaration).length, functions };
}

function splitVue(text: string): { scripts: string[]; markup: string } {
  const scripts: string[] = [];
  const markup = text.replace(STYLE_BLOCK, blank).replace(SCRIPT_BLOCK, (match, body: string) => {
    scripts.push(body);
    // The two script tags count as code, the body is counted by the parser.
    return `<script>${blank(match)}</script>`;
  });
  return { scripts, markup: markup.replace(HTML_COMMENT, blank) };
}

/** Counts script and template of a `.vue` file, not its styles. */
export function fileShape(path: string, text: string): FileShape {
  if (!path.endsWith(".vue")) return scriptShape(text);
  const { scripts, markup } = splitVue(text);
  const shapes = scripts.map(scriptShape);
  const markupLines = markup.split("\n").filter((line) => line.trim() !== "").length;
  return {
    codeLines: shapes.reduce((sum, shape) => sum + shape.codeLines, markupLines),
    imports: shapes.reduce((sum, shape) => sum + shape.imports, 0),
    functions: shapes.flatMap((shape) => shape.functions),
  };
}
