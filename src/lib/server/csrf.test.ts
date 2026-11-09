import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "./csrf";
import { ApiError, withErrors } from "./errors";

const URL_ = "https://cloudaudit.app/api/scans/live";
const req = (method: string, headers: Record<string, string> = {}) =>
  new Request(URL_, { method, headers: { host: "cloudaudit.app", ...headers } });

function code(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof ApiError ? `${e.status}:${e.code}` : "other";
  }
}

describe("assertSameOrigin", () => {
  it("allows safe methods from anywhere", () => {
    expect(code(() => assertSameOrigin(req("GET", { origin: "https://evil.com" }), true))).toBeNull();
    expect(code(() => assertSameOrigin(req("HEAD", { origin: "https://evil.com" }), true))).toBeNull();
  });
  it("allows same-origin POST", () => {
    expect(code(() => assertSameOrigin(req("POST", { origin: "https://cloudaudit.app" }), true))).toBeNull();
  });
  it("rejects cross-origin POST", () => {
    expect(code(() => assertSameOrigin(req("POST", { origin: "https://evil.com" }), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
    expect(code(() => assertSameOrigin(req("DELETE", { origin: "https://cloudaudit.app.evil.com" }), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
  });
  it("rejects a different port or a null origin", () => {
    expect(code(() => assertSameOrigin(req("POST", { origin: "https://cloudaudit.app:8443" }), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
    expect(code(() => assertSameOrigin(req("POST", { origin: "null" }), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
  });
  it("falls back to Referer when Origin is missing", () => {
    expect(code(() => assertSameOrigin(req("POST", { referer: "https://cloudaudit.app/scans/new" }), true))).toBeNull();
    expect(code(() => assertSameOrigin(req("POST", { referer: "https://evil.com/x" }), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
  });
  it("requires a header in production only", () => {
    expect(code(() => assertSameOrigin(req("POST"), true))).toBe("403:CSRF_ORIGIN_MISMATCH");
    expect(code(() => assertSameOrigin(req("POST"), false))).toBeNull();
  });
});

describe("withErrors CSRF integration", () => {
  it("returns the standard 403 JSON body", async () => {
    const handler = withErrors(async (r: Request) => new Response(r.method === "POST" ? "ok" : ""));
    const res = await handler(req("POST", { origin: "https://evil.com" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: { code: "CSRF_ORIGIN_MISMATCH", message: "Cross-origin request blocked" } });
  });
  it("passes same-origin requests through", async () => {
    const handler = withErrors(async (r: Request) => new Response(r.method === "POST" ? "ok" : ""));
    const res = await handler(req("POST", { origin: "https://cloudaudit.app" }));
    expect(await res.text()).toBe("ok");
  });
});
