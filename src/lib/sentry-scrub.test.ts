import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { redactUrl, scrubEvent } from "./sentry-scrub";

const TOKEN = "Zm9vYmFyLXNlY3JldC1yZXNldC10b2tlbi0xMjM0NTY";

describe("scrubEvent", () => {
  it("removes bodies, cookies and secret headers", () => {
    const e = scrubEvent({
      type: undefined,
      request: {
        data: { password: "hunter22", secretAccessKey: "abc" },
        cookies: { ca_session: "jwt" },
        headers: { cookie: "ca_session=jwt", authorization: "Bearer x", "upstash-signature": "sig", "user-agent": "ua" },
      },
    } as ErrorEvent);
    expect(e.request?.data).toBeUndefined();
    expect(e.request?.cookies).toBeUndefined();
    expect(e.request?.headers).toEqual({ "user-agent": "ua" });
  });

  it("redacts email-link tokens in the URL, query string, referer, breadcrumbs and transaction", () => {
    const url = `https://app.example/reset-password?token=${TOKEN}&x=1`;
    const e = scrubEvent({
      type: undefined,
      transaction: `/verify-email?token=${TOKEN}`,
      request: { url, query_string: `token=${TOKEN}`, headers: { referer: url } },
      breadcrumbs: [
        { category: "navigation", data: { from: "/login", to: `/reset-password?token=${TOKEN}` } },
        { category: "fetch", message: `POST /api/x?token=${TOKEN}`, data: { url: `/api/x?token=${TOKEN}` } },
      ],
    } as ErrorEvent);
    expect(JSON.stringify(e)).not.toContain(TOKEN);
    expect(e.request?.url).toBe("https://app.example/reset-password?token=[redacted]&x=1");
    expect(e.request?.query_string).toBeUndefined();
  });

  it("leaves ordinary URLs alone", () => {
    expect(redactUrl("/scans?cursor=abc&limit=25")).toBe("/scans?cursor=abc&limit=25");
  });
});
