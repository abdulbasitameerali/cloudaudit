import { afterEach, describe, expect, it } from "vitest";
import { ApiError } from "./errors";
import { LIMITS, clientIp, enforceLimit, memoryBackend, setRateLimitBackend } from "./rate-limit";

afterEach(() => setRateLimitBackend(undefined));

describe("memory backend", () => {
  it("allows up to the limit, then blocks until the window resets", async () => {
    let t = 1_000_000;
    const b = memoryBackend(() => t);
    const { limit, windowSec } = LIMITS["signup:ip"];
    for (let i = 0; i < limit; i++) expect((await b("signup:ip", "1.2.3.4")).success).toBe(true);
    expect((await b("signup:ip", "1.2.3.4")).success).toBe(false);
    expect((await b("signup:ip", "5.6.7.8")).success).toBe(true); // other keys unaffected
    t += windowSec * 1000;
    expect((await b("signup:ip", "1.2.3.4")).success).toBe(true);
  });
});

describe("enforceLimit", () => {
  it("throws 429 RATE_LIMITED with a Retry-After header", async () => {
    setRateLimitBackend(async () => ({ success: false, reset: Date.now() + 90_000 }));
    const err = await enforceLimit("login:ip", "1.2.3.4").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(429);
    expect(err.code).toBe("RATE_LIMITED");
    expect(Number(err.headers["Retry-After"])).toBeGreaterThanOrEqual(89);
  });

  it("is case-insensitive on keys (emails)", async () => {
    const seen: string[] = [];
    setRateLimitBackend(async (_n, key) => (seen.push(key), { success: true, reset: 0 }));
    await enforceLimit("login:email", "Alice@Example.COM");
    expect(seen).toEqual(["alice@example.com"]);
  });
});

describe("clientIp", () => {
  const req = (h: Record<string, string>) => new Request("http://x/", { headers: h });
  it("uses the first x-forwarded-for entry", () => expect(clientIp(req({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" }))).toBe("9.9.9.9"));
  it("falls back to x-real-ip, then 'unknown'", () => {
    expect(clientIp(req({ "x-real-ip": "8.8.8.8" }))).toBe("8.8.8.8");
    expect(clientIp(req({}))).toBe("unknown");
  });
});
