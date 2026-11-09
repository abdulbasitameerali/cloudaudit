/** Runs once when the Next.js server starts. A bad environment stops the server instead of failing later. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertEnv } = await import("./lib/server/env");
    assertEnv();
  }
}
