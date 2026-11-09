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
- getting CloudAudit to call a non-read-only AWS API, or to assume a role without the right ExternalId
- getting saved AWS keys or the per-user ExternalId out of the system
- bypassing email verification, rate limits, CSRF protection or session revocation

Out of scope: findings that need a compromised device or browser, missing headers with no demonstrated impact, and rate-limit bypasses that need thousands of IP addresses.

## How CloudAudit protects your data

- Live AWS scans use a read-only IAM role (`SecurityAudit`), with access limited by a per-user ExternalId. CloudAudit stores only the role ARN.
- Access keys are optional. Unless you choose to save them they're used once. Saved keys are encrypted with AES-256-GCM, and the encryption keys can be rotated.
- The scanner code can only send List/Get/Describe requests to AWS (plus `sts:AssumeRole`). An automated test enforces this.
- Passwords are hashed with bcrypt (cost 12). Email links are single-use, expire, and are stored only as SHA-256 hashes.
- You can export your data or delete your account from Settings. Scans are deleted automatically after 12 months.
