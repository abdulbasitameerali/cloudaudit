// Applies pending Prisma migrations. Uses the direct (non-pooled) connection when one is set:
// Neon's pooler (PgBouncer, transaction mode) can't run migrations.
// DATABASE_URL_UNPOOLED is what `neon init` and the Vercel–Neon integration provide.
// Usage: npm run db:deploy   (also used as the Vercel build step: npm run db:deploy && npm run build)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

// Local runs: read .env without printing it (Vercel/CI pass real env vars, which take precedence).
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}

const direct = process.env.DATABASE_URL_UNPOOLED || process.env.DIRECT_DATABASE_URL;
const url = direct || process.env.DATABASE_URL;
if (!url) {
  console.error("db:deploy: set DATABASE_URL (and DATABASE_URL_UNPOOLED for Neon)");
  process.exit(1);
}
console.log(`db:deploy: using the ${direct ? "direct (unpooled)" : "DATABASE_URL"} connection`);

const r = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DATABASE_URL: url },
});
process.exit(r.status ?? 1);
