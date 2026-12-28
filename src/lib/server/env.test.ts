import { describe, expect, it } from "vitest";
import { assertEnv, emailVerificationRequired } from "./env";

const base = {
  DATABASE_URL: "postgresql://u:p@host/db",
  JWT_SECRET: "x".repeat(40),
  ENCRYPTION_KEY: "ab".repeat(32),
} as unknown as NodeJS.ProcessEnv;

describe("assertEnv", () => {
  it("accepts a valid env", () => expect(() => assertEnv(base)).not.toThrow());

  it("allows AWS_ENDPOINT outside production (Moto in dev / CI)", () =>
    expect(() => assertEnv({ ...base, AWS_ENDPOINT: "http://localhost:5000" })).not.toThrow());

  const prodEmail = {
    APP_URL: "https://cloudaudit.example", RESEND_API_KEY: "re_test", EMAIL_FROM: "CloudAudit <noreply@cloudaudit.example>",
    UPSTASH_REDIS_REST_URL: "https://example.upstash.io", UPSTASH_REDIS_REST_TOKEN: "token", CRON_SECRET: "c".repeat(32), QSTASH_TOKEN: "q", QSTASH_CURRENT_SIGNING_KEY: "sig_a", QSTASH_NEXT_SIGNING_KEY: "sig_b",
  };

  it("accepts a complete production env", () =>
    expect(() => assertEnv({ ...base, ...prodEmail, VERCEL_ENV: "production" })).not.toThrow());

  it("accepts simple mode in production (no Resend, Upstash, QStash or cron)", () =>
    expect(() => assertEnv({ ...base, APP_URL: "https://cloudaudit.example", VERCEL_ENV: "production" })).not.toThrow());

  it("rejects half-configured optional services", () => {
    expect(() => assertEnv({ ...base, RESEND_API_KEY: "re_x" })).toThrow(/EMAIL_FROM/);
    expect(() => assertEnv({ ...base, UPSTASH_REDIS_REST_URL: "https://x.upstash.io" })).toThrow(/UPSTASH/);
    expect(() => assertEnv({ ...base, QSTASH_TOKEN: "q" })).toThrow(/QSTASH/);
    expect(() => assertEnv({ ...base, CRON_SECRET: "short" })).toThrow(/CRON_SECRET/);
  });

  it("requires https APP_URL in production", () => {
    expect(() => assertEnv({ ...base, VERCEL_ENV: "production" })).toThrow(/APP_URL/);
    expect(() => assertEnv({ ...base, ...prodEmail, APP_URL: "http://cloudaudit.example", VERCEL_ENV: "production" })).toThrow(/APP_URL/);
  });

  it("rejects AWS_ENDPOINT in Vercel production", () =>
    expect(() => assertEnv({ ...base, ...prodEmail, VERCEL_ENV: "production", AWS_ENDPOINT: "http://moto:5000" })).toThrow(/AWS_ENDPOINT/));

  it("allows AWS_ENDPOINT on Vercel preview", () =>
    expect(() => assertEnv({ ...base, VERCEL_ENV: "preview", AWS_ENDPOINT: "http://moto:5000" })).not.toThrow());

  it("rejects the all-zero dev encryption key in production", () =>
    expect(() => assertEnv({ ...base, ...prodEmail, APP_ENV: "production", ENCRYPTION_KEY: "0".repeat(64) })).toThrow(/ENCRYPTION_KEY/));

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

describe("EMAIL_VERIFICATION switch", () => {
  const prod = { ...base, VERCEL_ENV: "production", APP_URL: "https://cloudaudit.example" };
  const mail = { RESEND_API_KEY: "re_x", EMAIL_FROM: "a@b.example" };

  it("defaults to on only where emails can be sent", () => {
    expect(emailVerificationRequired(base)).toBe(true);
    expect(emailVerificationRequired({ ...prod, ...mail })).toBe(true);
    expect(emailVerificationRequired(prod)).toBe(false);
  });
  it("can be turned off and on, in production too", () => {
    expect(emailVerificationRequired({ ...base, EMAIL_VERIFICATION: "off" })).toBe(false);
    expect(emailVerificationRequired({ ...prod, ...mail, EMAIL_VERIFICATION: "off" })).toBe(false);
    expect(emailVerificationRequired({ ...prod, ...mail, EMAIL_VERIFICATION: "on" })).toBe(true);
  });
  it("rejects typos, and on without an email provider in production", () => {
    expect(() => assertEnv({ ...base, EMAIL_VERIFICATION: "false" })).toThrow(/must be on or off/);
    expect(() => assertEnv({ ...prod, EMAIL_VERIFICATION: "on" })).toThrow(/needs RESEND_API_KEY/);
    expect(() => assertEnv({ ...prod, EMAIL_VERIFICATION: "off" })).not.toThrow();
  });
});
