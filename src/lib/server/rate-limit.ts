import { Ratelimit, type Duration } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { ApiError } from "./errors";
import { isProductionDeploy } from "./env";

/**
 * Rate limits for abuse-prone endpoints. Production uses Upstash Redis (shared across all
 * serverless instances); without UPSTASH_* env (local dev, tests, simple mode) a per-process memory store is used.
 */
export const LIMITS = {
  "login:ip": { limit: 20, windowSec: 10 * 60 },
  // Per email+IP stops guessing one account from one place without letting an attacker lock a victim
  // out from everywhere; the looser per-email limit catches attempts spread over many IPs.
  "login:email-ip": { limit: 10, windowSec: 15 * 60 },
  "login:email": { limit: 50, windowSec: 60 * 60 },
  "signup:ip": { limit: 5, windowSec: 60 * 60 },
  "forgot:ip": { limit: 5, windowSec: 60 * 60 },
  "forgot:email": { limit: 3, windowSec: 60 * 60 },
  "resend-verification:user": { limit: 3, windowSec: 60 * 60 },
  "token:ip": { limit: 20, windowSec: 60 * 60 },
  "scan-config:user": { limit: 30, windowSec: 60 * 60 },
  "scan-live:user": { limit: 10, windowSec: 60 * 60 },
  "account-delete:user": { limit: 5, windowSec: 60 * 60 },
} as const satisfies Record<string, { limit: number; windowSec: number }>;

export type LimitName = keyof typeof LIMITS;

interface Outcome { success: boolean; reset: number }
type Backend = (name: LimitName, key: string) => Promise<Outcome>;

/** Fixed-window counter in memory. Only for a single local process. */
export function memoryBackend(now: () => number = Date.now): Backend {
  const windows = new Map<string, { count: number; reset: number }>();
  return async (name, key) => {
    const { limit, windowSec } = LIMITS[name];
    const id = `${name}:${key}`;
    const t = now();
    let w = windows.get(id);
    if (!w || w.reset <= t) {
      w = { count: 0, reset: t + windowSec * 1000 };
      windows.set(id, w);
    }
    w.count++;
    return { success: w.count <= limit, reset: w.reset };
  };
}

function upstashBackend(): Backend {
  const redis = Redis.fromEnv(); // UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
  const limiters = new Map<LimitName, Ratelimit>();
  return async (name, key) => {
    let rl = limiters.get(name);
    if (!rl) {
      const { limit, windowSec } = LIMITS[name];
      rl = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(limit, `${windowSec} s` as Duration), prefix: `ca:rl:${name}` });
      limiters.set(name, rl);
    }
    const { success, reset } = await rl.limit(key);
    return { success, reset };
  };
}

let backend: Backend | undefined;
function getBackend(): Backend {
  if (backend) return backend;
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) backend = upstashBackend();
  else {
    // Simple mode: limits are per serverless instance, so weaker than Upstash, but still slow down abuse.
    if (isProductionDeploy()) console.warn("[rate-limit] UPSTASH_* not set: using per-instance memory limits");
    backend = memoryBackend();
  }
  return backend;
}

/** Test hook. */
export function setRateLimitBackend(b: Backend | undefined) {
  backend = b;
}

/** Throws 429 RATE_LIMITED (with Retry-After) once `key` has used up the limit called `name`. */
export async function enforceLimit(name: LimitName, key: string): Promise<void> {
  if (process.env.RATE_LIMIT_DISABLED === "1" && !isProductionDeploy()) return;
  const { success, reset } = await getBackend()(name, key.toLowerCase());
  if (success) return;
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
  throw new ApiError(429, "RATE_LIMITED", `Too many attempts. Try again in ${retryAfter < 120 ? `${retryAfter} seconds` : `${Math.ceil(retryAfter / 60)} minutes`}.`, undefined, {
    "Retry-After": String(retryAfter),
  });
}

/**
 * Client IP for rate limiting. On Vercel the first x-forwarded-for entry is set by the platform.
 * Behind other proxies make sure they overwrite (not append to) this header, or it can be spoofed.
 */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip")?.trim() || "unknown";
}
