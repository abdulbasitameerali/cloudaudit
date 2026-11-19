# Security policy

CloudAudit connects to people's cloud accounts, so security reports are taken seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Report privately instead:

- **GitHub:** use "Report a vulnerability" on this repository's Security tab (private vulnerability reporting).
- **Email:** `[security contact address]`  <!-- TODO before launch: add a monitored address -->

Include what you found, steps to reproduce, and the impact you think it has. You'll get a reply within 5 working days, and we'll keep you updated until it's fixed. Credit is given in the release notes unless you'd rather stay anonymous.

Please don't access other users' data, run denial-of-service tests, or use social engineering. Test only with your own accounts.

## Scope

In scope: the CloudAudit web app and API, and the CloudFormation template in `public/cloudaudit-role.yaml`.

Especially interesting:
- reading or changing another user's scans, connections or account (tenant isolation)
- getting CloudAudit to call a non-read-only AWS, Google Cloud or Azure API, or to assume a role without the right ExternalId
- getting the SSH scanner to run anything other than its fixed read-only commands, to connect to a private
  address (SSRF) in production, or to accept a server whose host key changed
- getting saved keys (AWS, Google Cloud, Azure, SSH) or the per-user ExternalId out of the system
- bypassing email verification, rate limits, CSRF protection or session revocation

Out of scope: findings that need a compromised device or browser, missing headers with no demonstrated impact, and rate-limit bypasses that need thousands of IP addresses.

## How CloudAudit protects your data

- Live AWS scans use a read-only IAM role (`SecurityAudit`), with access limited by a per-user ExternalId. CloudAudit stores only the role ARN.
- Access keys are optional. Unless you choose to save them they're used once. Saved keys are encrypted with AES-256-GCM, and the encryption keys can be rotated.
- The scanner code can only send List/Get/Describe requests to AWS (plus `sts:AssumeRole`). An automated test enforces this.
- Google Cloud scans use a service-account key with Viewer + Security Reviewer, and Azure scans a service principal with Reader.
  Both scanners send only read requests (tests enforce it: GET only, plus Google's read-only `projects.getIamPolicy`).
  Keys are checked before they're saved and stored encrypted with AES-256-GCM.
- Linux server scans log in over SSH with a key (no passwords) as a dedicated non-root user:
  - **Fixed commands only.** The scanner runs a constant list of read-only commands (`src/lib/ssh/live-scan.ts`, `COMMANDS`).
    Nothing you type becomes part of a command; host and user name are validated to plain characters. A test fails if a
    command could write, delete or escalate.
  - **Host key pinning.** On first connect you confirm the server's SHA-256 host key fingerprint, exactly like `ssh` asks.
    Every later scan refuses to log in if the key differs.
  - **No private networks.** In production the target must resolve only to public addresses: private, loopback,
    link-local (including the 169.254.169.254 metadata service), CGNAT and reserved ranges are refused, and CloudAudit
    connects to the checked IP so DNS can't switch it afterwards.
  - Timeouts (10 s connect, 20 s per command, 60 s total) and a 256 KB output cap.
- Passwords are hashed with bcrypt (cost 12). Email links are single-use, expire, and are stored only as SHA-256 hashes.
- You can export your data or delete your account from Settings. Scans are deleted automatically after 12 months.
