import * as Sentry from "@sentry/nextjs";

/** Runs once when the Next.js server starts. A bad environment stops the server instead of failing later. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertEnv } = await import("./lib/server/env");
    assertEnv();
    await import("../sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

/** Reports errors thrown in server components, route handlers and middleware (no-op without SENTRY_DSN). */
export const onRequestError = Sentry.captureRequestError;
