import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePolicyDocument } from "./live-scan";

const commandsIn = (file: string) =>
  [...readFileSync(join(__dirname, file), "utf8").matchAll(/\b([A-Z][A-Za-z0-9]+)Command\b/g)].map((m) => m[1]);

describe("AWS code is read-only", () => {
  it("live scanner imports only List/Get/Describe commands", () => {
    const commands = commandsIn("live-scan.ts");
    expect(commands.length).toBeGreaterThan(0);
    expect(commands.filter((c) => !/^(List|Get|Describe)/.test(c))).toEqual([]);
  });

  it("assume-role.ts uses AssumeRole and nothing else", () => {
    expect([...new Set(commandsIn("assume-role.ts"))]).toEqual(["AssumeRole"]);
  });

  it("no other AWS file sends commands", () => {
    const files = readdirSync(__dirname).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    for (const f of files.filter((f) => !["live-scan.ts", "assume-role.ts"].includes(f))) {
      expect({ file: f, commands: commandsIn(f) }).toEqual({ file: f, commands: [] });
    }
  });
});

describe("parsePolicyDocument", () => {
  it("decodes URL-encoded IAM documents", () => {
    const doc = encodeURIComponent(JSON.stringify({ Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] }));
    expect(parsePolicyDocument(doc)).toEqual([{ effect: "Allow", actions: ["*"], resources: ["*"] }]);
  });
});
