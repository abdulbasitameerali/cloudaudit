import { describe, expect, it } from "vitest";
import { assertEnv } from "./env";

const base = {
  DATABASE_URL: "postgresql://u:p@host/db",
  JWT_SECRET: "x".repeat(40),
  ENCRYPTION_KEY: "ab".repeat(32),
} as unknown as NodeJS.ProcessEnv;

describe("assertEnv", () => {
  it("accepts a valid env", () => expect(() => assertEnv(base)).not.toThrow());

  it("allows AWS_ENDPOINT outside production (Moto in dev / CI)", () =>
    expect(() => assertEnv({ ...base, AWS_ENDPOINT: "http://localhost:5000" })).not.toThrow());

  it("rejects AWS_ENDPOINT in Vercel production", () =>
    expect(() => assertEnv({ ...base, VERCEL_ENV: "production", AWS_ENDPOINT: "http://moto:5000" })).toThrow(/AWS_ENDPOINT/));

  it("allows AWS_ENDPOINT on Vercel preview", () =>
    expect(() => assertEnv({ ...base, VERCEL_ENV: "preview", AWS_ENDPOINT: "http://moto:5000" })).not.toThrow());

  it("rejects the all-zero dev encryption key in production", () =>
    expect(() => assertEnv({ ...base, APP_ENV: "production", ENCRYPTION_KEY: "0".repeat(64) })).toThrow(/ENCRYPTION_KEY/));

  it("lists every problem without leaking values", () => {
    const secret = "short-secret";
    let msg = "";
    try {
      assertEnv({ JWT_SECRET: secret } as unknown as NodeJS.ProcessEnv);
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/DATABASE_URL/);
    expect(msg).toMatch(/JWT_SECRET/);
    expect(msg).toMatch(/ENCRYPTION_KEY/);
    expect(msg).not.toContain(secret);
  });
});
