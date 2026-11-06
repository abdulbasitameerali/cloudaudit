# CloudAudit: Week 6 Report

## Summary
Week 6 delivers one complete vertical slice of the **config scan**. A logged-in user uploads a Terraform or JSON cloud config. The rule engine checks it against 10 misconfiguration rules and gives it a 0–100 security score. The scan and its findings are saved and can be viewed later.

> **Note on Weeks 1–5:** the project folder was empty when Week 6 began, so the existing Weeks 1–5 code was not available. The app was scaffolded fresh. A minimal multi-tenant auth was added (bcrypt + JWT in an httpOnly cookie) so that tenant isolation could be built and tested. If the original auth code turns up, it should replace `src/lib/server/{session,auth}.ts` and `src/app/api/auth/*`.

## Stack
Next.js 15 (App Router, TypeScript) · Tailwind CSS 4 · Prisma 6 + PostgreSQL (Neon free tier) · Zod 3 · bcryptjs · jose (JWT) · `@cdktf/hcl2json` (Terraform parsing) · Vitest 3

## What was built

### 1. Rule engine (`src/lib/engine/`)
- `types.ts` defines one **normalized resource model** for all providers: `storage_bucket`, `firewall`, `database`, `disk`, `iam_user`, `iam_policy`. Each property is `true`, `false` or `undefined`. `undefined` means "unknown from this input" and never produces a finding.
- `rules.ts` holds 10 **pure rule functions** (`Resource -> Finding | null`):

| ID | Rule | Severity |
|---|---|---|
| CA-001 | Storage bucket publicly accessible (S3/GCS/Azure Blob) | critical |
| CA-002 | SSH 22 open to 0.0.0.0/0 | high |
| CA-003 | RDP 3389 open to 0.0.0.0/0 | high |
| CA-004 | Database publicly accessible | critical |
| CA-005 | Database storage not encrypted | high |
| CA-006 | Disk / EBS volume not encrypted | medium |
| CA-007 | Bucket versioning disabled | low |
| CA-008 | IAM user without MFA | high |
| CA-009 | IAM policy with `*` action on `*` resource | critical |
| CA-010 | Root account access keys present | critical |

- **Score:** `max(0, 100 − Σ weight)`, with weights critical 25, high 15, medium 8, low 3.
- **Normalizers:**
  - `terraform.ts` handles AWS Terraform: `aws_s3_bucket` (plus `_acl`, `_versioning` and `_public_access_block`), `aws_security_group`, `aws_security_group_rule`, `aws_db_instance`, `aws_ebs_volume`, `aws_iam_user` (plus `_login_profile`) and IAM policies written as literal JSON or heredoc.
  - `gcp.ts` handles a Cloud Asset Inventory export: Bucket, Firewall, Cloud SQL Instance and Disk.
  - `azure.ts` handles an ARM template / exported template: Storage accounts and blobServices, NSGs, SQL servers with firewall rules and TDE, and PostgreSQL/MySQL flexible servers.
- `parse.ts` detects the format from the extension and JSON shape. Input it cannot parse throws `ConfigParseError`, which the API returns as **422**.

### 2. Database (`prisma/schema.prisma`)
- `User`, `Scan` (id, userId, mode, provider, status, score, fileName, resourceCount, createdAt) and `Finding` (linked to Scan with cascade delete).
- Indexes: `Scan(userId)`, `Scan(userId, createdAt)` and `Finding(scanId)`.

### 3. API and error handling
- `src/lib/server/errors.ts` is the central handler. `withErrors()` wraps every route. `ApiError`, `ZodError` and unknown errors all map to `{ error: { code, message, details? } }`. Unknown errors are logged on the server and return a generic 500 with **no stack trace**.
- Tenant isolation: `src/lib/server/scans.ts` filters every query by `userId`. `GET /api/scans/:id` returns **404** (not 403) for another user's scan, so scan IDs can't be probed.
- `src/middleware.ts` redirects unauthenticated users away from `/scans/*`.

### 4. UI
`/login`, `/signup`, `/scans/new` (upload), `/scans` (history), `/scans/[id]` (score card, severity counts, findings table with severity badges and remediation).

### 5. Demo samples (`/samples`)
| File | Rules triggered |
|---|---|
| `aws-misconfigured.tf` | CA-001 to CA-009 (9 rules) |
| `gcp-misconfigured.json` | CA-001, 002, 003, 004, 007 |
| `azure-misconfigured.json` | CA-001, 002, 003, 004, 005, 007 |

## API endpoints implemented
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/signup` | – | `{email, password}` → 201, sets session cookie |
| POST | `/api/auth/login` | – | `{email, password}` → 200, sets session cookie |
| POST | `/api/auth/logout` | – | Clears the cookie |
| POST | `/api/scans/config` | ✔ | multipart `file` (.tf/.json, ≤2MB) → 201 `{scan}` |
| GET | `/api/scans` | ✔ | User's scans, newest first (max 100) |
| GET | `/api/scans/:id` | ✔ | Scan plus findings sorted by severity; 404 if not owned |

Error codes: `UNAUTHORIZED` 401, `VALIDATION_ERROR` 400, `BAD_REQUEST` 400, `EMAIL_TAKEN` 409, `INVALID_CREDENTIALS` 401, `NOT_FOUND` 404, `UNPARSEABLE_CONFIG` 422, `INTERNAL_ERROR` 500.

## Test results
- `npm test`: **30 / 30 passing** (`src/lib/engine/engine.test.ts`). Every rule is tested against the sample files, along with negative cases, scoring, provider detection and rejection of unknown formats.
- `npm run build`: **passes**, including type check and lint.
- Manual smoke test on `next start` (no database connected):
  - `GET /api/scans` returns 401 JSON.
  - Signup with bad input returns 400 with field-level details.
  - `/scans` redirects with 307 to `/login?next=/scans`.
- **Not yet verified:** the full upload → save → view flow against a real Neon database. This needs `DATABASE_URL`; see the setup steps below.

## Setup
```bash
cp .env.example .env        # fill DATABASE_URL (Neon) and JWT_SECRET (32+ chars)
npm install
npx prisma migrate dev --name init
npm run dev
```

## Screenshots to take
1. Signup page and a validation error (for example, a short password).
2. Empty Scan History.
3. New Scan page with `aws-misconfigured.tf` selected.
4. Scan Result for the AWS sample: score 0, severity counts and the findings table with remediation.
5. Scan Results for the GCP and Azure samples.
6. Scan History with all 3 scans.
7. Upload error: a `.txt` file or a file over 2MB (Zod message shown).
8. Tenant isolation: a second user opens the first user's `/scans/<id>` and gets 404.
9. Terminal running `npm test` with 30 passing.
10. Neon dashboard / `npx prisma studio` showing `Scan` and `Finding` rows.

## Problems faced
- **Empty starting repo.** The Weeks 1–5 code was not in the folder, so the app was scaffolded fresh with minimal auth.
- **Terraform parsing in Next.js.** `@cdktf/hcl2json` uses a Go WASM bridge that webpack cannot bundle (`Can't resolve 'performance'`). This was fixed with `serverExternalPackages` in `next.config.ts`.
- **What static config can't show.** Some rules can't be decided from config files alone:
  - Terraform cannot express MFA. CA-008 is therefore reported only for users with a console login profile.
  - Root access keys (CA-010) only appear in the AWS credential report, so CA-010 is tested with an inline fixture and will be exercised by the live scan.
  - Policies built with `jsonencode()` are skipped because the expression can't be evaluated statically.
- **Always-encrypted services.** GCP disks and Cloud SQL, and Azure managed disks, are encrypted at rest by the platform, so CA-005 and CA-006 never fire for them. This is by design.

## Plan for Week 7: Live AWS scan
1. Add `src/lib/server/crypto.ts` to encrypt AWS keys at rest with AES-256-GCM. The 32-byte key comes from `ENCRYPTION_KEY`, and each record gets a random 12-byte IV plus an auth tag. Add a `CloudCredential` Prisma model.
2. Use AWS SDK v3 **read-only** calls:
   - `S3: ListBuckets, GetBucketAcl, GetPublicAccessBlock, GetBucketVersioning`
   - `EC2: DescribeSecurityGroups, DescribeVolumes`
   - `RDS: DescribeDBInstances`
   - `IAM: GenerateCredentialReport / GetCredentialReport, ListPolicies, GetPolicyVersion`

   Each call will be checked against the SDK docs before use. A guard test will fail if any non-`Get/List/Describe/Generate` command is imported.
3. Add an AWS live normalizer that outputs the same `Resource` model, so all 10 rules (including CA-008 and CA-010) work without changes.
4. Add `POST /api/scans/live` and a "Live AWS" tab on the New Scan page, with a link to an IAM `SecurityAudit` / `ReadOnlyAccess` setup guide.
5. Add integration tests for the API routes against a test database.
