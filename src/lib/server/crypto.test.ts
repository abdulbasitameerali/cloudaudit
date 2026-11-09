import { createCipheriv, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { decrypt, encrypt, needsReencrypt } from "./crypto";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);
const saved = { ...process.env };

function useKeys(env: Record<string, string | undefined>) {
  delete process.env.ENCRYPTION_KEY_ID;
  delete process.env.ENCRYPTION_KEYS_OLD;
  Object.assign(process.env, env);
}

/** What the old (v1) code produced, to prove existing database rows stay readable. */
function legacyV1(plaintext: string, hexKey: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(hexKey, "hex"), iv);
  const ct = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

beforeEach(() => useKeys({ ENCRYPTION_KEY: KEY_A }));
afterEach(() => { process.env = { ...saved }; });

describe("AES-256-GCM", () => {
  it("round-trips and never contains the plaintext", () => {
    const secret = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
    const ct = encrypt(secret);
    expect(ct).not.toContain(secret);
    expect(ct.startsWith("v2:k1:")).toBe(true);
    expect(decrypt(ct)).toBe(secret);
  });

  it("uses a fresh IV each time", () => expect(encrypt("x")).not.toBe(encrypt("x")));

  it("rejects tampered ciphertext", () => {
    const parts = encrypt("hello").split(":");
    const ct = Buffer.from(parts[4], "base64");
    ct[0] ^= 1;
    parts[4] = ct.toString("base64");
    expect(() => decrypt(parts.join(":"))).toThrow();
  });
});

describe("key rotation", () => {
  it("still reads legacy v1 values", () => {
    expect(decrypt(legacyV1("old secret", KEY_A))).toBe("old secret");
  });

  it("reads values from a retired key and re-encrypts with the new one", () => {
    const old = encrypt("rotate me"); // k1 = KEY_A
    useKeys({ ENCRYPTION_KEY: KEY_B, ENCRYPTION_KEY_ID: "k2", ENCRYPTION_KEYS_OLD: `k1:${KEY_A}` });
    expect(decrypt(old)).toBe("rotate me");
    expect(needsReencrypt(old)).toBe(true);
    const fresh = encrypt(decrypt(old));
    expect(fresh.startsWith("v2:k2:")).toBe(true);
    expect(needsReencrypt(fresh)).toBe(false);
  });

  it("reads a legacy v1 value made with a now-retired key", () => {
    const old = legacyV1("very old", KEY_A);
    useKeys({ ENCRYPTION_KEY: KEY_B, ENCRYPTION_KEY_ID: "k2", ENCRYPTION_KEYS_OLD: `k1:${KEY_A}` });
    expect(decrypt(old)).toBe("very old");
    expect(needsReencrypt(old)).toBe(true);
  });

  it("fails clearly once the old key is removed", () => {
    const old = encrypt("gone");
    useKeys({ ENCRYPTION_KEY: KEY_B, ENCRYPTION_KEY_ID: "k2" });
    expect(() => decrypt(old)).toThrow(/Unknown encryption key id "k1"/);
  });

  it("rejects bad key config", () => {
    useKeys({ ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEYS_OLD: "k1:nothex" });
    expect(() => encrypt("x")).toThrow(/ENCRYPTION_KEYS_OLD/);
    useKeys({ ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_ID: "k1", ENCRYPTION_KEYS_OLD: `k1:${KEY_B}` });
    expect(() => encrypt("x")).toThrow(/must not reuse/);
  });
});
