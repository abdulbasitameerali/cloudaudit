# CloudAudit: 5-Minute Live Demo Script (Week 7 Midterm)

## Before the panel arrives (T-15 min)

1. Start Docker Desktop and wait until it says "Engine running".
2. In the project folder:
   ```bash
   docker compose up -d --build
   npm run demo:reset
   npm run smoke
   ```
   If `docker compose up` fails with "port 3000 ... Only one usage of each socket address", a `npm run dev` server is still running: stop it (Ctrl+C in its terminal) and run `docker compose up -d` again.
   `npm run smoke` must end with `13/13 steps passed`. If it fails, switch to the **Backup plan** now, not during the demo.
3. Open a browser **private window** at http://localhost:3000 (no old session cookie).
4. Open a second private window (or a different browser) for the tenant-isolation step. Leave it on http://localhost:3000/signup.
5. Have the `samples/` folder open in File Explorer.
6. Close notifications and other apps. Zoom the browser to 110–125%.

Use a fresh email each run, for example `demo1@uni.edu`, `demo2@uni.edu`. Password: `demo-pass-123`.

## The demo (5 minutes)

### 0:00–0:30 Intro
- "CloudAudit scans cloud configuration for the misconfigurations behind most cloud breaches: public buckets, open SSH, unencrypted databases, admin IAM policies. It works on config files and on a live AWS account, with read-only access."

### 0:30–1:00 Sign up
1. Click **Create free account** (or **Get started**).
2. Type `demo1@uni.edu` and a 3-character password, click submit. Point out the validation error ("Password must be at least 8 characters").
3. Enter `demo-pass-123`, submit. You land on the dashboard / scan area, logged in.
- Say: "Passwords are bcrypt-hashed; the session is a signed JWT in an httpOnly cookie."

### 1:00–2:15 Config scan (the three samples)
1. Click **New scan** → **Config upload** tab.
2. Drag `samples/aws-misconfigured.tf` onto the drop zone (or click **Try a sample file** → AWS Terraform). Click **Run scan**.
3. On the result page, point to: the **score (0/100)**, the severity counts, and the findings table. Open one critical finding and read its **Fix:** line.
4. Click **New scan** again, run `samples/gcp-misconfigured.json`. Say: "Same 10 rules, different cloud: everything is normalized into one resource model."
5. (If time) run `samples/azure-misconfigured.json`.

### 2:15–3:30 Live AWS scan
1. Click **New scan** → **Live AWS** tab.
2. Access key ID `testing`, secret access key `testing`, region `us-east-1`. Click **Run live scan**.
3. Say: "This is AWS SDK v3 making real API calls. For the demo it's pointed at Moto, an AWS emulator, so no real account is touched. The scanner only calls List, Get and Describe; a unit test fails the build if any write command is imported. The keys are stored encrypted with AES-256-GCM."
4. On the result, point to the findings only a live scan can find: **IAM user without MFA** (`alice`) and the `*:*` IAM policy, plus the public RDS instance and open security group.

### 3:30–4:15 Scan history
1. Click **Scan history**. Show the 3–4 scans, newest first, with mode (config/live), provider and score.
2. Click an older scan to show results are saved in PostgreSQL.

### 4:15–4:45 Tenant isolation
1. Copy the URL of a scan result (`/scans/<id>`).
2. In the second private window, sign up as `demo2@uni.edu`. Paste the URL.
3. Show the **404 / not found** page. Say: "Every query is filtered by user ID, and another user's scan returns 404, not 403, so IDs can't even be probed."

### 4:45–5:00 Close
- "Next: scheduled scans, PDF reports, and more AWS services." Take questions.

## Backup plan

### If Moto / Docker fails (live scan errors or hangs)
- Skip the Live AWS section. Say: "The live scanner is covered by integration tests against Moto," and show the terminal screenshot of `npm run smoke` / `npm run test:integration` passing (take it the day before).
- Spend the extra time on the config scans: run all three samples and compare the scores.
- Quick fix to try **once** (30 seconds max): `npm run demo:reset`, then retry.

### If the app container or local database fails
- Run the app outside Docker against Neon (needs `.env` with the Neon `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`):
  ```bash
  npm run build
  npm start
  ```
- Config scans with the three samples work without Moto or the internet beyond Neon.

### If the network fails completely (no Neon, no Wi-Fi)
- The Docker stack is fully local (Postgres + Moto + app), so the whole demo still runs with no network once images are built. **Build the images the day before.**
- If Docker itself won't start: show the screenshots listed in `WEEK7_REPORT.md` and run `npm test` live (30+ unit tests, no network or DB needed) to show the rule engine on the three sample files.

### If the browser has a stale session
- Use a new private window. Log out from the user menu.
