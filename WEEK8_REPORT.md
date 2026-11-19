# CloudAudit: Week 8 Report (Multi-cloud and server live scans)

## Summary
Live scans used to cover only AWS. Week 8 adds three more live-scan options, all read-only and all running through the same background job system, rule engine and score:

| Option | How the user connects | What is scanned |
|---|---|---|
| **Google Cloud** | Service-account key (Viewer + Security Reviewer) | Cloud Storage buckets and their IAM, Compute firewalls and disks, Cloud SQL, project IAM |
| **Azure** | Service principal with the Reader role | Storage accounts (public access, versioning), network security groups, Azure SQL (+ firewall rules), PostgreSQL and MySQL flexible servers, in every subscription it can read |
| **Linux server** | SSH key for a dedicated non-root user | SSH settings, services listening on all interfaces, host firewall, extra UID-0 accounts, `/etc/shadow` permissions, pending security updates |

Seven new rules cover servers (CA-011 to CA-017). The ten cloud rules (CA-001 to CA-010) now apply to live Google Cloud and Azure scans too.

## Design
1. **One pipeline for every provider** (`src/lib/scanners`). Each provider implements `planParts` (check the connection, return the parts to scan) and `runPart`. The existing AWS scanner moved behind this interface unchanged. Queued jobs still carry only a connection id or AES-256-GCM ciphertext, never a plaintext secret.
2. **Same findings for live and config scans.** The Google Cloud and Azure scanners reshape API responses into the formats the config-file normalizers already read (Cloud Asset Inventory records, ARM resources), then run them through `normalizeGcp` / `normalizeAzure`. A live scan and a config scan of the same project therefore give the same findings.
3. **Small dependencies.** Google Cloud uses `google-auth-library` for the token and plain REST calls; Azure uses `@azure/identity` for the token and plain ARM REST calls (the plan proposed one `@azure/arm-*` SDK per service; REST did the same job with one package). SSH uses `ssh2`.
4. **Database.** Migration `0006_multicloud_live` is additive only: new enum values (`ssh`, `SERVICE_ACCOUNT`, `SERVICE_PRINCIPAL`, `SSH_KEY`) and two nullable columns (`label`, `hostKeyFingerprint`).

## Security of the SSH scanner
Connecting into a user's server is the riskiest feature, so it has the most safeguards:
- **Fixed commands only.** A constant list of seven read-only commands. Nothing the user types is part of a command, and host and user names are restricted to plain characters. A test fails if any command could write, delete or escalate privileges.
- **Host key pinning.** On first connect, CloudAudit reads the server's host key without logging in and shows its SHA-256 fingerprint, just like `ssh` does. The user confirms it, and every later scan refuses to log in if the key changes (possible man-in-the-middle).
- **No private networks (SSRF).** In production the hostname must resolve only to public IPs. Private, loopback, link-local (including the cloud metadata address 169.254.169.254), CGNAT and reserved ranges are refused, and the scanner connects to the checked IP so DNS can't switch it afterwards.
- **Key login as a non-root user, timeouts and an output cap.** No password logins are supported.
- Unknown results (for example the firewall status, which often needs root) become warnings, never findings, so the scanner doesn't report problems it can't see.

## Testing
- **Unit tests: 118 passing** (35 new for SSH, 8 for Google Cloud, 7 for Azure). Google Cloud and Azure scanners are tested with recorded API responses, including pagination, disabled APIs, rejected keys and read-only guards.
- **Integration tests: 26 passing.** These run the AWS scanner against Moto, scan jobs against Postgres, and the SSH scanner against a real, deliberately misconfigured OpenSSH server (`tests/ssh`, Alpine pinned by digest; added to CI). The SSH tests check the expected findings, a changed host key being refused, a wrong key being reported, and private addresses being refused in production mode.
- **Browser check.** The test server was added through the UI: the host key fingerprint shown matched the server's ED25519 key, the connection was saved, and the scan completed through the job system with score 22 (CA-011, CA-012, CA-013, CA-015, CA-016). Invalid and fake Google Cloud and Azure credentials were rejected with clear messages.

## Not yet verified
- **Real Google Cloud and Azure accounts.** Moto has no equivalent for them, so the plan's last check, scanning a free-tier GCP project and an Azure free account, still has to be done once the app is deployed. The API endpoints and versions used are the documented, generally available ones.
- **SSH from Vercel.** Outbound SSH from a Vercel function should work (it is plain TCP), but it has only been tested locally.

## Known limitations
- Google Cloud scans one project per key; Azure scans up to 25 subscriptions per connection.
- The SSH scanner targets mainstream Linux (Debian/Ubuntu, RHEL/Fedora family, Alpine). Firewall status needs ufw or firewalld, and the update count needs apt or dnf.
- A server must be reachable from the internet on its SSH port, because CloudAudit runs in the cloud.
