import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt } from "./crypto";

beforeAll(() => {
  process.env.ENCRYPTION_KEY = "a".repeat(64);
});

describe("AES-256-GCM", () => {
  it("round-trips and never contains the plaintext", () => {
    const secret = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";
    const ct = encrypt(secret);
    expect(ct).not.toContain(secret);
    expect(decrypt(ct)).toBe(secret);
  });
  it("uses a fresh IV each time", () => expect(encrypt("x")).not.toBe(encrypt("x")));
  it("rejects tampered ciphertext", () => {
    const [v, iv, tag, ct] = encrypt("hello").split(":");
    const flipped = Buffer.from(ct, "base64");
    flipped[0] ^= 1;
    expect(() => decrypt([v, iv, tag, flipped.toString("base64")].join(":"))).toThrow();
  });
});
