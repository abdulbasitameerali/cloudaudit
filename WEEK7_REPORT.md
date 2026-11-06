# CloudAudit: Week 7 Report (Midterm Prototype Verification)

## Summary
Week 7 adds no features. It verifies the prototype end to end for the midterm demo: the full user journey runs through the real API against a real PostgreSQL database and a live (emulated) AWS account, and it is now repeatable with one command, `npm run smoke`.

## What was done
1. **End-to-end verification.** Signup, login, config scans of all 3 samples, a live AWS scan against Moto, scan history, scan result and tenant isolation were all tested through the HTTP API with PostgreSQL. **No bugs were found and no application code was changed.**
2. **Docker stack.** `docker compose up --build` builds and starts Postgres, Moto and the app. The app container applies migrations on start (`prisma migrate deploy`). `npm run demo:reset` restarts Moto and seeds the misconfigured resources.
3. **Moto pinned.** `docker-compose.yml` now pins `motoserver/moto` to the exact image pulled on 2026-11-06 (`sha256:4ec079cb…e3e5e`, moto `5.2.6.dev`). That `:latest` image is a dev build with no matching release tag, so it is pinned by digest. A future Moto release can no longer change demo behaviour.
4. **Smoke test.** `scripts/smoke-test.ts` (`npm run smoke`) runs the whole journey and prints PASS/FAIL per step. It exits non-zero on failure. Set `BASE_URL` to test a server that is not on `http://localhost:3000`. It runs on Node 22.6+ type stripping, so no new dependency was added.
5. **`DEMO_SCRIPT.md`.** A click-by-click 5-minute demo, with backup plans for Moto, Docker or network failure.

## Smoke test output
Run on 2026-11-06 against the Docker stack (app container + Postgres 16 + Moto), after `npm run demo:reset`:

```
CloudAudit smoke test against http://localhost:3001

PASS  Unauthenticated GET /api/scans returns 401
PASS  Signup user A  (smoke-a-1793949525992@example.com)
PASS  Login user A
PASS  Login with wrong password returns 401
PASS  Config scan: aws-misconfigured.tf  (score 0, 9 findings, rules CA-001,CA-002,CA-003,CA-004,CA-005,CA-006,CA-007,CA-008,CA-009)
PASS  Config scan: gcp-misconfigured.json  (score 17, 5 findings, rules CA-001,CA-002,CA-003,CA-004,CA-007)
PASS  Config scan: azure-misconfigured.json  (score 2, 6 findings, rules CA-001,CA-002,CA-003,CA-004,CA-005,CA-007)
PASS  Live AWS scan against Moto  (score 0, 9 resources, rules CA-001,CA-002,CA-003,CA-004,CA-005,CA-006,CA-007,CA-008,CA-009)
PASS  Scan history lists all scans, newest first  (4 scans)
PASS  Scan result returns score and findings  (9 findings)
PASS  Signup user B  (smoke-b-1793949525992@example.com)
PASS  Tenant isolation: user B gets 404 on user A's scans  (4 scans checked)
PASS  Tenant isolation: user B's history is empty

13/13 steps passed
```

(Port 3001 was used because a `next dev` server was already using port 3000. The compose file itself still maps 3000.)

## Screenshots to take
1. Terminal: `docker compose ps` with postgres (healthy), moto and app all up.
2. Terminal: `npm run demo:reset` showing "Seeded Moto … user alice, policy … god-mode".
3. Terminal: `npm run smoke` ending in `13/13 steps passed`.
4. Signup page with the short-password validation error.
5. Scan result for `aws-misconfigured.tf`: score 0, severity counts, findings table with a **Fix:** line visible.
6. Scan results for the GCP (score 17) and Azure (score 2) samples.
7. New scan → Live AWS tab filled with `testing` / `testing` / `us-east-1`.
8. Live scan result showing CA-008 (IAM user `alice` without MFA) and CA-009 (`*:*` policy).
9. Scan history with all four scans, newest first.
10. Second user opening the first user's `/scans/<id>` and getting the 404 page.
11. `npx prisma studio` (or the Neon dashboard) showing `Scan`, `Finding` and `CloudCredential` rows, with `encryptedPayload` unreadable.
12. Terminal: `npm test` passing.

## Known limitations
- **Neon not verified this week.** The task said `DATABASE_URL` was set in `.env`, but no `.env` file existed in the repo, so the journey was verified against the Docker PostgreSQL 16 instead. The app code is identical for both. To verify on Neon: create `.env` from `.env.example`, then run `npx prisma migrate deploy`, `npm run build && npm start`, and `npm run smoke`.
- **Live scan is tested only against Moto**, not a real AWS account. Moto's responses can differ from AWS (for example, credential report details), so CA-010 (root access keys) is not exercised by the demo seed.
- **Moto is a dev build** (`5.2.6.dev`) pinned by digest. If the image is deleted from Docker Hub the pin will not pull; keep the image cached locally before the demo.
- **Session cookie is `Secure` in production mode.** The Docker app runs with `NODE_ENV=production` over plain HTTP. Browsers accept this on `localhost`, but the app won't keep a session if it is opened over plain HTTP on a LAN IP.
- **Live scans run synchronously** inside the HTTP request (`maxDuration` 60 s). This is fine for Moto but could time out on a large real account.
- **One AWS region per live scan**, and only S3, EC2 security groups and volumes, RDS and IAM are covered.
- **Static config limits** from Week 6 still apply: no MFA in Terraform, `jsonencode()` policies are skipped, and CA-010 can't be decided from config files.
- **UI in progress.** A separate frontend redesign (dashboard, settings, new components) was uncommitted in the working tree during this verification. The Docker image tested above was built from that working tree, so the demo UI depends on that work being committed as is.
