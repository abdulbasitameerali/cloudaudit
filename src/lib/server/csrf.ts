import { ApiError } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

/** Hosts this request may legitimately originate from (Host header, forwarded host, URL host). */
function allowedHosts(req: Request): Set<string> {
  const hosts = new Set<string>();
  const add = (h: string | null | undefined) => h && hosts.add(h.split(",")[0].trim().toLowerCase());
  add(req.headers.get("host"));
  add(req.headers.get("x-forwarded-host"));
  try {
    add(new URL(req.url).host);
  } catch {
    /* ignore */
  }
  return hosts;
}

/**
 * Throws a 403 ApiError when a state-changing request's Origin (or Referer) doesn't match the
 * request host. Requests carrying neither header are only allowed outside production
 * (smoke tests, Vitest, curl during development).
 */
export function assertSameOrigin(req: Request, isProduction = process.env.NODE_ENV === "production"): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) return;

  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const source = origin ?? referer;

  if (!source) {
    if (isProduction) throw new ApiError(403, "CSRF_ORIGIN_MISMATCH", "Missing Origin header");
    return;
  }

  const sourceHost = hostOf(source);
  if (!sourceHost || !allowedHosts(req).has(sourceHost)) {
    throw new ApiError(403, "CSRF_ORIGIN_MISMATCH", "Cross-origin request blocked");
  }
}
