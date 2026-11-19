import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy · CloudAudit" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="[Date]">
      <LegalSection title="1. Who is responsible">
        <p>CloudAudit is operated by <strong>[Operator name]</strong> (&quot;we&quot;), contactable at <strong>[Contact email]</strong>. This policy explains what data the Service stores, why, and how you can delete it.</p>
      </LegalSection>

      <LegalSection title="2. What we store">
        <ul>
          <li><strong>Account data:</strong> your email address and a bcrypt hash of your password. We never store your password in plain text.</li>
          <li><strong>Scan results:</strong> findings, the security score, resource identifiers and the name of the file you scanned.</li>
          <li><strong>AWS connection details (live scans only):</strong> either an IAM role ARN and ExternalId, or AWS access keys encrypted with AES-256-GCM before they are saved.</li>
          <li><strong>Google Cloud, Azure and server connection details (live scans only):</strong> a service-account key, a service-principal secret, or an SSH private key, each encrypted with AES-256-GCM before it is saved, plus a display label (project, subscription or user@host) and, for servers, the host key fingerprint you confirmed.</li>
        </ul>
      </LegalSection>

      <LegalSection title="3. What we do not store">
        <p><strong>Uploaded configuration files are parsed in memory and are not stored.</strong> Only the resulting findings and the file name are kept.</p>
        <p>Live cloud scans only call read APIs (for AWS: List, Get and Describe operations). Server scans run a fixed list of read-only commands. We do not copy the contents of your storage buckets, databases, files or other resources; only the settings needed for the checks are read, and only the findings are stored.</p>
      </LegalSection>

      <LegalSection title="4. Why we use it">
        <ul>
          <li>To create and secure your account and keep you logged in.</li>
          <li>To run scans and show you your scan history.</li>
          <li>To send account-related emails (planned), such as email verification or password resets.</li>
          <li>To prevent abuse (rate limiting) and to find and fix errors.</li>
        </ul>
        <p>We do not sell your data or use it for advertising. Legal basis: [to be confirmed, e.g. performance of a contract and legitimate interests].</p>
      </LegalSection>

      <LegalSection title="5. Service providers">
        <p>We use the following providers to run the Service. They process data only on our behalf:</p>
        <ul>
          <li><strong>Vercel</strong>: application hosting.</li>
          <li><strong>Neon</strong>: Postgres database hosting, where the data in section 2 is stored.</li>
          <li><strong>Resend</strong>: sending account emails (your email address).</li>
          <li><strong>Upstash</strong>: rate limiting (IP addresses or account identifiers, kept briefly).</li>
          <li><strong>Sentry</strong>: error monitoring (technical error details, which may include request metadata).</li>
        </ul>
        <p>Some of these providers may process data outside your country. [Details of data-transfer safeguards to be confirmed.]</p>
      </LegalSection>

      <LegalSection title="6. Cookies">
        <p>We use a single essential cookie to keep you logged in. We do not use advertising or tracking cookies.</p>
      </LegalSection>

      <LegalSection title="7. Retention and deletion">
        <p>We keep your data for as long as your account exists. You can delete your account at any time from <Link href="/settings" className="text-primary hover:underline">Settings</Link>; this permanently deletes your account, scan results and stored connection details. Limited copies may remain in provider backups or logs for [retention period] before they are overwritten.</p>
        <p>We recommend also revoking access at the source: deactivate AWS access keys or delete the IAM role, delete the Google Cloud service-account key, delete the Azure app registration, and remove CloudAudit&apos;s key from the server&apos;s <code>authorized_keys</code>.</p>
      </LegalSection>

      <LegalSection title="8. Your rights">
        <p>Depending on where you live, you may have the right to access, correct, delete or export your data, and to complain to a data-protection authority. Contact us at [Contact email] to make a request.</p>
      </LegalSection>

      <LegalSection title="9. Security">
        <p>Passwords are hashed with bcrypt, stored keys are encrypted with AES-256-GCM, and traffic is served over HTTPS. No system is perfectly secure, so please use a unique password and least-privilege, read-only access.</p>
      </LegalSection>

      <LegalSection title="10. Changes">
        <p>We may update this policy; the date above shows the latest version.</p>
      </LegalSection>
    </LegalPage>
  );
}
