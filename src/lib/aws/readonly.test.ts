import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parsePolicyDocument } from "./live-scan";

describe("live scanner is read-only", () => {
  it("imports only List/Get/Describe commands", () => {
    const src = readFileSync(join(__dirname, "live-scan.ts"), "utf8");
    const commands = [...src.matchAll(/\b([A-Z][A-Za-z0-9]+)Command\b/g)].map((m) => m[1]);
    expect(commands.length).toBeGreaterThan(0);
    const writes = commands.filter((c) => !/^(List|Get|Describe)/.test(c));
    expect(writes).toEqual([]);
  });
});

describe("parsePolicyDocument", () => {
  it("decodes URL-encoded IAM documents", () => {
    const doc = encodeURIComponent(JSON.stringify({ Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] }));
    expect(parsePolicyDocument(doc)).toEqual([{ effect: "Allow", actions: ["*"], resources: ["*"] }]);
  });
});
