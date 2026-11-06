import { execFileSync } from "node:child_process";

/** Resets Moto and seeds the misconfigured resources before the integration suite runs. */
export default async function setup() {
  const endpoint = (process.env.AWS_ENDPOINT ||= "http://localhost:5000");
  try {
    await fetch(`${endpoint}/moto-api/`);
  } catch {
    throw new Error(`Moto is not reachable at ${endpoint}. Start it with: docker compose up -d moto`);
  }
  const res = await fetch(`${endpoint}/moto-api/reset`, { method: "POST" });
  if (!res.ok) throw new Error(`Moto reset failed: ${res.status}`);
  execFileSync(process.execPath, ["scripts/seed-moto.mjs"], { stdio: "inherit", env: process.env });
}
