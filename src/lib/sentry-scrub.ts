import type { ErrorEvent } from "@sentry/nextjs";

/**
 * Removes data that can hold secrets before an event leaves the app:
 * - request bodies (passwords, AWS access keys), cookies (session token), auth headers
 * - single-use tokens in URLs: email links look like /reset-password?token=..., and a reset token is as
 *   good as the password until it's used. Redacted in the request URL, query string and breadcrumbs.
 */
const SECRET_PARAMS = /([?&](?:token|code|key|secret|signature)=)[^&#\s"]*/gi;
const SECRET_HEADERS = /^(cookie|authorization|x-api-key|upstash-signature)$/i;

export const redactUrl = (s: string) => s.replace(SECRET_PARAMS, "$1[redacted]");

function redactDeep(v: unknown, depth = 0): unknown {
  if (depth > 4) return v;
  if (typeof v === "string") return redactUrl(v);
  if (Array.isArray(v)) return v.map((x) => redactDeep(x, depth + 1));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactDeep(x, depth + 1)]));
  return v;
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.url) event.request.url = redactUrl(event.request.url);
    if (event.request.headers) {
      for (const h of Object.keys(event.request.headers)) {
        if (SECRET_HEADERS.test(h)) delete event.request.headers[h];
        else if (/^referer$/i.test(h)) event.request.headers[h] = redactUrl(event.request.headers[h]);
      }
    }
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((b) => ({
      ...b,
      ...(b.message ? { message: redactUrl(b.message) } : {}),
      ...(b.data ? { data: redactDeep(b.data) as typeof b.data } : {}),
    }));
  }
  if (event.transaction) event.transaction = redactUrl(event.transaction);
  return event;
}
