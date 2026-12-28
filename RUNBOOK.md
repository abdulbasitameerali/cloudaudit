# CloudAudit runbook

How to deploy, operate and recover CloudAudit in production (Vercel + Neon + Upstash, all free tiers).

## 1. Services and environment

| Service | Used for | Env vars |
|---|---|---|
| Vercel | Hosting, cron (`vercel.json`) | `APP_URL`, `CRON_SECRET` |
| Neon Postgres | Database | `DATABASE_URL` (pooled), `DATABASE_URL_UNPOOLED` (direct, for migrations; see §3) |
| Upstash Redis | Rate limiting | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| Upstash QStash | Background scan jobs | `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`, `QSTASH_NEXT_SIGNING_KEY` |
| Resend | Verification and reset emails | `RESEND_API_KEY`, `EMAIL_FROM` |
| AWS (CloudAudit's own account) | `sts:AssumeRole` into customer roles | `CLOUDAUDIT_AWS_ACCOUNT_ID`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` |
| App secrets | Sessions, encryption | `JWT_SECRET`, `ENCRYPTION_KEY`, `ENCRYPTION_KEY_ID`, `ENCRYPTION_KEYS_OLD` |

**Simple mode.** Only `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `APP_URL`, `JWT_SECRET` and `ENCRYPTION_KEY` (+ `ENCRYPTION_KEY_ID`) are required. Upstash, QStash, Resend and `CRON_SECRET` are optional; add each when ready and redeploy:
- No Resend: new accounts start verified, and "Forgot password" returns "not available". Nothing is emailed or logged.
- No Upstash: rate limits are per serverless instance (weaker).
- No QStash: live scans run inside the request function after the 202 (limit `maxDuration` 60 s, no redelivery). Fine for small accounts.
- No `CRON_SECRET`: the daily retention job is rejected (401), so old scans aren't deleted.

**Email verification switch:** set `EMAIL_VERIFICATION` to `off` to skip the "verify your email" step or `on` to require it, then redeploy. `on` needs Resend. While it is off, anyone can sign up with an address they do not own, so turn it on for a public launch. Accounts created while it was off must verify once it is on.

A half-configured service (e.g. `RESEND_API_KEY` without `EMAIL_FROM`) is rejected at boot.

The app **refuses to start in production** if any required variable is missing or unsafe (`src/lib/server/env.ts`), and it never accepts `AWS_ENDPOINT` there. A failed boot shows the list of problems in the Vercel function logs. The values themselves are never printed.

CloudAudit's own AWS IAM user must have only this policy:

```json
{ "Version": "2012-10-17", "Statement": [{ "Effect": "Allow", "Action": "sts:AssumeRole", "Resource": "arn:aws:iam::*:role/CloudAuditReadOnly" }] }
```

## 2. Deploy

1. Push to `main`. CI runs lint, typecheck, unit tests, build, then Moto + Postgres integration tests.
2. Vercel builds the commit. **Migrations run before the new code takes traffic:** the Vercel build command is `npm run db:deploy && npm run build`. `db:deploy` uses the direct database URL (§3).
3. After deploy, check `GET /api/health` (once monitoring is set up) and run one config scan with a sample file.

Migrations must be backward-compatible with the previous release: add columns as nullable or with defaults, and only drop them in a later release.

## 3. Database (Neon)

- **Connection pooling:** on Vercel, every function instance opens connections, so use Neon's **pooled** connection string (host contains `-pooler`) as `DATABASE_URL` for the app.
- **Migrations:** `prisma migrate deploy` needs a **direct** connection (the pooler can't run them). `npm run db:deploy` uses `DATABASE_URL_UNPOOLED` when it's set and falls back to `DATABASE_URL`. `neon init` and Vercel's Neon integration both provide `DATABASE_URL_UNPOOLED`, so locally just run:
  ```bash
  npm run db:deploy
  ```
  On Vercel, use the build command `npm run db:deploy && npm run build`.
- **Project:** `cloudaudit` (`withered-frost-66510337`), AWS US East (N. Virginia), in org `org-weathered-morning-19404449`. Console: https://console.neon.tech/app/projects/withered-frost-66510337/
- **Branches:** `main` is production (Vercel uses it). `dev` (`br-royal-fog-bcs0ejuz`) is for local development: the local `.env` and `.neon` point at it, so test accounts and scans never touch production data. Run `npm run db:deploy` on both branches when adding migrations (locally for `dev`; the Vercel build does `main`). To start `dev` over from production's schema and data, use **Reset from parent** on the branch in the Neon console.
- **Backups:** Neon keeps point-in-time restore history (the free tier keeps a short window; check the current limit in the Neon console). Nothing to schedule.

### Restore after data loss or a bad migration

1. In the Neon console, **create a branch from a point in time** just before the incident. This doesn't touch production.
2. Check the branch: `psql "<branch url>" -c 'select count(*) from "User"'`, and run the app against it locally if needed.
3. Either point `DATABASE_URL` at the branch (fastest), or make it the new primary branch in Neon.
4. Redeploy on Vercel so every instance reconnects.
5. Write down what was lost between the restore point and the incident, and tell affected users.

**Test this once before launch** and record the date here: `[not yet tested]`.

## 4. Background scan jobs (QStash)

Live scans are split into parts: `global` (S3, IAM) plus one `region:<name>` part per enabled region (EC2, RDS). Each part is a QStash message to `POST /api/jobs/scan-part`, signed and verified with the signing keys.

- **Retries:** QStash redelivers a part when the worker returns 5xx (throttling, transient errors), up to 3 attempts in total (`MAX_ATTEMPTS` in `src/lib/jobs/scan-jobs.ts`). Parts are idempotent, so a redelivery never duplicates findings.
- **Stuck scans:** a scan still `RUNNING` after 15 minutes is closed the next time anyone opens it. Unfinished parts become "not scanned (timed out)" warnings and the score is calculated from what finished.
- **Find stuck or failed parts:**
  ```sql
  select s.id, s."createdAt", p.key, p.status, p.attempts, p.error
  from "ScanPart" p join "Scan" s on s.id = p."scanId"
  where p.status <> 'DONE' order by s."createdAt" desc limit 50;
  ```
- **QStash dashboard:** failed deliveries show up in Upstash's QStash console (DLQ).
- **Rotate the QStash signing keys:** roll them in the Upstash console. The app accepts both the current and the next key, so update both env vars and redeploy.
- Job payloads never contain plaintext secrets: role scans carry only a connection id, and one-off keys are AES-256-GCM sealed.

## 5. Routine operations

| Task | How |
|---|---|
| Rotate `ENCRYPTION_KEY` | Generate a new key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Set it with a new `ENCRYPTION_KEY_ID`, put the old one in `ENCRYPTION_KEYS_OLD` as `k1:<hex>`, deploy, run `DATABASE_URL=<direct> npm run rotate-keys`, then remove the old key and deploy again. |
| Rotate `JWT_SECRET` | Change it and redeploy. Every user is signed out. |
| Sign out one user everywhere | `update "User" set "tokenVersion" = "tokenVersion" + 1 where email = '...';` |
| Data retention | Vercel Cron calls `/api/cron/retention` daily at 03:00 UTC (scans older than `SCAN_RETENTION_DAYS`, default 365). Check its runs in Vercel → Cron Jobs. |
| User asks for deletion | They can do it in Settings → Your data. To do it for them: `delete from "User" where email = '...';` (cascades). |
| Rate limit complaints | Limits are in `src/lib/server/rate-limit.ts`; counters live in Upstash Redis under `ca:rl:*` and expire on their own. |

## 6. Incidents

1. **Leaked secret** (JWT, encryption key, AWS key of CloudAudit's account, Upstash/Resend tokens): rotate it (§5) and redeploy. For CloudAudit's AWS key, also deactivate it in IAM straight away. Customer roles still require each user's ExternalId, so a leaked CloudAudit key alone can't scan anyone.
2. **Suspected data breach:** take a Neon branch snapshot for investigation, rotate all secrets, and tell affected users and your supervisor/university. Saved access keys are encrypted, but treat them as exposed if the encryption key may have leaked too: delete them (`delete from "CloudCredential" where type = 'ACCESS_KEY';`) and ask those users to rotate their AWS keys.
3. **Leaked customer secret** (a saved Google Cloud key, Azure secret or SSH key): delete the connection in the database (`delete from "CloudCredential" where id = '...';`) and tell the user to revoke it at the source (delete the service-account key / app registration, remove the line from `authorized_keys`). Google Cloud, Azure and SSH need no extra env vars or services.
4. **Scanner bug that calls a write API:** this should be impossible (read-only tests for every scanner fail CI: `src/lib/aws/readonly.test.ts`, `src/lib/gcp`, `src/lib/azure` and `src/lib/ssh` tests), and customer roles only grant `SecurityAudit`. If it ever happens, disable live scans by unsetting `CLOUDAUDIT_AWS_ACCOUNT_ID` and redeploying.
