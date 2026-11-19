# CloudAudit

Zero-cost cloud misconfiguration scanner for students and startups (FYP).

- **Config scan:** upload AWS Terraform (`.tf`), a GCP Cloud Asset Inventory export or an Azure ARM template (`.json`).
- **Live AWS scan:** a read-only IAM role (or keys). Only List/Get/Describe APIs are called; saved keys are encrypted with AES-256-GCM.
- **Live Google Cloud scan:** a service-account key with Viewer + Security Reviewer. Storage, Compute firewalls and disks, Cloud SQL, project IAM.
- **Live Azure scan:** a service principal with Reader. Storage accounts, NSGs, Azure SQL, PostgreSQL/MySQL flexible servers, every subscription it can read.
- **Linux server scan (SSH):** key login as a non-root user, host key confirmed on first connect, fixed read-only commands. Checks SSH settings, exposed services, host firewall, extra root accounts, `/etc/shadow` permissions and pending security updates (rules CA-011 to CA-017).

## Run everything with Docker

```bash
docker compose up -d --build
npm install
npm run demo:reset
```

Open http://localhost:3000, sign up, choose **New scan → Live AWS** and enter any keys (for example `testing` / `testing`) with region `us-east-1`. Moto accepts any credentials.

If port 3000 is already used on your machine, start with `APP_PORT=3030 docker compose up -d --build` and open http://localhost:3030.

New accounts must verify their email before a live scan. In Docker there is no email provider: the link is written to `./.data/outbox.jsonl` (and the app log). `npm run smoke` reads it automatically.

`npm run demo:reset` restarts Moto (clearing its in-memory state) and seeds these misconfigured resources: a public S3 bucket without versioning, a security group with SSH and RDP open to 0.0.0.0/0, an unencrypted EBS volume, a public unencrypted RDS instance, IAM user `alice` (console password, no MFA) and a `*:*` IAM policy.

## Run the app locally (Postgres and Moto still in Docker)

```bash
docker compose up -d postgres moto
cp .env.example .env
npx prisma migrate deploy
npm run moto:seed
npm run dev
```

In `.env`, set `DATABASE_URL=postgresql://cloudaudit:cloudaudit@localhost:5432/cloudaudit`, a 32+ character `JWT_SECRET` and a 64-hex-character `ENCRYPTION_KEY`.

## Tests

| Command | What it runs |
|---|---|
| `npm test` | Unit tests: the 10 rules on `/samples`, AES-GCM, and a read-only guard on the scanner |
| `npm run test:integration` | Live AWS scanner against Moto (resets and seeds it first), the SSH scanner against a deliberately misconfigured sshd, and scan jobs against Postgres. Needs Moto on `AWS_ENDPOINT` (default `http://localhost:5000`) and `docker compose --profile test up -d --build sshd-test`; the SSH and database tests are skipped when those aren't available |

`AWS_ENDPOINT` is for local development only. When it is set, every AWS SDK client uses it, and S3 uses path-style URLs (`forcePathStyle: true`).

## Monitoring

- **Health check:** `GET /api/health` returns `{ "ok": true, "db": "up", "version": "…" }` with status 200, or 503 with `"db": "down"` when Postgres does not answer `SELECT 1` within 5 seconds. It needs no login, is not rate limited and returns no secrets, so it can be used by an uptime monitor (for example UptimeRobot or Better Stack free tier). `version` is the short Vercel commit SHA, or the `package.json` version locally.
- **Errors (Sentry):** set `SENTRY_DSN` and `NEXT_PUBLIC_SENTRY_DSN` (see `.env.example`). Without them Sentry is fully off, so local dev and CI need nothing.
  - Server errors are reported through `onRequestError` in `src/instrumentation.ts` and from the 500 branch of `toErrorResponse` (`src/lib/server/errors.ts`). Expected 4xx errors (`ApiError`, validation) are not reported.
  - Browser errors go through the same-origin `/monitoring` tunnel, so the CSP stays `connect-src 'self'` and ad blockers do not drop them.
  - PII: no user info, cookies or HTTP bodies are collected, and `beforeSend` (`src/lib/sentry-scrub.ts`) strips request bodies, cookies and auth headers, since bodies can hold passwords or AWS keys.
  - Source maps are uploaded at build time only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set.
