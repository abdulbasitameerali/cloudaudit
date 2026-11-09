# CloudAudit

Zero-cost cloud misconfiguration scanner for students and startups (FYP).

- **Config scan:** upload AWS Terraform (`.tf`), a GCP Cloud Asset Inventory export or an Azure ARM template (`.json`).
- **Live AWS scan:** enter read-only AWS keys. Only List/Get/Describe APIs are called, and keys are stored encrypted with AES-256-GCM.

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
| `npm run test:integration` | Live AWS scanner against Moto. Resets and seeds Moto first, then asserts the expected findings. Needs Moto on `AWS_ENDPOINT` (default `http://localhost:5000`) |

`AWS_ENDPOINT` is for local development only. When it is set, every AWS SDK client uses it, and S3 uses path-style URLs (`forcePathStyle: true`).
