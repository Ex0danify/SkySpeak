// Contract between gateway and browser, every control frame type the gateway (any non-test `.ts` under `src/` outside `src/lib/`
// and `src/protocol/`) puts on the socket must be declared in the frame files of `src/protocol`. Both sides are read as source
// text, so a sender added without declaring its frame fails here wherever it lives.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const gatewayRoot = resolve(import.meta.dirname, "../../../../src");
const protocolRoot = resolve(gatewayRoot, "protocol");

// lib/ imports nothing of the gateway (dependency-cruiser), so it cannot put frames on the socket. protocol/ only declares them.
function gatewayFiles(): string[] {
  return (readdirSync(gatewayRoot, { recursive: true }) as string[])
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts") && !file.startsWith("lib/") && !file.startsWith("protocol/"))
    .sort();
}

const gatewayPaths = gatewayFiles();
const gatewaySource = gatewayPaths.map((file) => readFileSync(resolve(gatewayRoot, file), "utf8")).join("\n");

const frameFiles = readdirSync(protocolRoot)
  .filter((file) => file.endsWith("Frames.ts"))
  .sort()
  .map((file) => ts.createSourceFile(file, readFileSync(resolve(protocolRoot, file), "utf8"), ts.ScriptTarget.Latest, true));

/**
 * `type: "x"` literals in the gateway that are not browser-bound frames, like the SDP description kind, the browser-to-gateway
 * command names (`voice-protocol`, screen-share signals) and internal directory-sync events. Matched by name because the scan
 * covers all of `src/`.
 */
const NOT_A_FRAME = new Set([
  "offer",
  "switchChannel",
  "clientEnter",
  "clientLeave",
  "clientMoved",
  "clientUpdated",
  "screenShareStart",
  "screenShareStop",
  "screenShareJoin",
  "screenShareLeave",
]);

function gatewayFrameTypes(): string[] {
  const types = new Set<string>();
  for (const match of gatewaySource.matchAll(/\btype:\s*"([A-Za-z]+)"/g)) {
    if (!NOT_A_FRAME.has(match[1])) types.add(match[1]);
  }
  return [...types].sort();
}

type Members = Record<string, string>;
type Branch = { tag: string; node: ts.TypeLiteralNode; file: ts.SourceFile };

/** Optional property names mapped to their type text, for the members of a type literal or interface. */
function optionalMembers(members: ts.NodeArray<ts.TypeElement>, file: ts.SourceFile): Members {
  const out: Members = {};
  for (const member of members) {
    if (ts.isPropertySignature(member) && member.type && member.questionToken) out[member.name.getText(file)] = member.type.getText(file);
  }
  return out;
}

/** The type literal branches of every union in the frame files that carry a `type` tag. */
function frameBranches(): Branch[] {
  const branches: Branch[] = [];
  for (const file of frameFiles) {
    for (const node of file.statements) {
      if (!ts.isTypeAliasDeclaration(node) || !ts.isUnionTypeNode(node.type)) continue;
      for (const branch of node.type.types) {
        if (!ts.isTypeLiteralNode(branch)) continue;
        const tag = branch.members.find((m) => ts.isPropertySignature(m) && m.name.getText(file) === "type");
        const text = tag && ts.isPropertySignature(tag) ? tag.type?.getText(file) : undefined;
        if (text?.startsWith('"')) branches.push({ tag: text.slice(1, -1), node: branch, file });
      }
    }
  }
  return branches;
}

const unionTypes = () =>
  frameBranches()
    .map((branch) => branch.tag)
    .sort();

/** Optional members of the frame with this `type` tag, or of its `inside` property when that is a type literal. */
function unionMember(tag: string, inside?: string): Members | undefined {
  const branch = frameBranches().find((candidate) => candidate.tag === tag);
  if (!branch) return undefined;
  if (!inside) return optionalMembers(branch.node.members, branch.file);
  const nested = branch.node.members.find((m) => ts.isPropertySignature(m) && m.name.getText(branch.file) === inside);
  return nested && ts.isPropertySignature(nested) && nested.type && ts.isTypeLiteralNode(nested.type)
    ? optionalMembers(nested.type.members, branch.file)
    : undefined;
}

function interfaceMembers(name: string): Members | undefined {
  for (const file of frameFiles) {
    const node = file.statements.find((n): n is ts.InterfaceDeclaration => ts.isInterfaceDeclaration(n) && n.name.text === name);
    if (node) return optionalMembers(node.members, file);
  }
  return undefined;
}

describe("ServerFrame contract with the gateway", () => {
  it("reads the gateway source files (fails loudly on an empty list)", () => {
    expect(gatewayPaths.length, `no gateway sources found under src/`).toBeGreaterThan(0);
  });

  it("finds the senders and the declarations (guards against a scan silently matching nothing)", () => {
    expect(gatewayFrameTypes().length).toBeGreaterThan(25);
    expect(unionTypes().length).toBeGreaterThan(40);
  });

  it("declares every frame type the gateway sends", () => {
    const union = new Set(unionTypes());
    const missing = gatewayFrameTypes().filter((type) => !union.has(type));
    expect(missing, `gateway sends types missing from src/protocol: ${missing.join(", ")}`).toEqual([]);
  });

  it("declares no type the gateway never sends", () => {
    const sent = new Set(gatewayFrameTypes());
    const unsent = unionTypes().filter((type) => !sent.has(type));
    expect(unsent, `src/protocol has frame types no sender produces: ${unsent.join(", ")}`).toEqual([]);
  });

  it("declares each type once", () => {
    const all = unionTypes();
    expect(new Set(all).size).toBe(all.length);
  });

  // The optional `params` next to `code`/`message` is the only addition to these frames. Read from the syntax tree, so the
  // check does not depend on how the type is wrapped.
  it.each([
    ["error", () => unionMember("error", "error")],
    ["screenShareError", () => unionMember("screenShareError")],
    ["serverEvent payload", () => interfaceMembers("ServerEvent")],
  ])("accepts optional params on %s", (_name, find) => {
    const members = find();
    expect(members, "type not found in src/protocol").toBeDefined();
    expect(members?.params).toBe("MessageParams");
  });
});
