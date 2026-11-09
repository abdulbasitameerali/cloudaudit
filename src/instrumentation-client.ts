import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "./lib/sentry-scrub";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  // Successor of `sendDefaultPii: false` in SDK v11: no user info, cookies or HTTP bodies.
  dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false },
  tracesSampleRate: 0,
  beforeSend: scrubEvent,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
