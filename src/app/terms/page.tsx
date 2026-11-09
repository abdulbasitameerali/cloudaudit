import type { Metadata } from "next";
import Link from "next/link";
import { ADVISORY_DISCLAIMER, LegalPage, LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service · CloudAudit" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="[Date]">
      <LegalSection title="1. Who we are">
        <p>CloudAudit (&quot;the Service&quot;) is operated by <strong>[Operator name]</strong>, contactable at <strong>[Contact email]</strong>. It was built as a final-year university project. By creating an account or using the Service you agree to these Terms.</p>
      </LegalSection>

      <LegalSection title="2. What the Service does">
        <p>CloudAudit checks cloud configurations for common misconfigurations. You can either upload a configuration file (Terraform, a GCP Cloud Asset Inventory export or an Azure ARM template), or connect an AWS account for a live scan. Each scan produces findings, a 0–100 score and suggested remediation steps.</p>
        <p>Live AWS scans only call read APIs (List, Get and Describe operations). The Service does not create, change or delete resources in your account.</p>
      </LegalSection>

      <LegalSection title="3. Results are advisory only">
        <p><strong>{ADVISORY_DISCLAIMER}</strong></p>
        <p>The Service checks a limited set of rules and may miss issues or report false positives. You remain responsible for the security of your cloud environment and for reviewing any change before applying it. Remediation suggestions are general guidance, not professional advice.</p>
      </LegalSection>

      <LegalSection title="4. Your responsibilities">
        <ul>
          <li>Only scan configuration files and cloud accounts you own or are authorised to assess.</li>
          <li>Grant CloudAudit the minimum read-only access needed, preferably an IAM role with an ExternalId, and revoke it when you no longer need live scans.</li>
          <li>Keep your login details secure and tell us at [Contact email] if you suspect your account has been misused.</li>
          <li>Do not attempt to disrupt, overload, reverse-engineer or bypass the security or rate limits of the Service, or use it for anything unlawful.</li>
        </ul>
      </LegalSection>

      <LegalSection title="5. Your data">
        <p>How we handle your data is described in the <Link href="/privacy" className="text-primary hover:underline">Privacy Policy</Link>. You can delete your account and all associated data at any time from <Link href="/settings" className="text-primary hover:underline">Settings</Link>.</p>
      </LegalSection>

      <LegalSection title="6. Availability">
        <p>The Service is provided free of charge, as-is and as-available. It runs on free hosting tiers and may be changed, limited, interrupted or discontinued at any time without notice.</p>
      </LegalSection>

      <LegalSection title="7. Limitation of liability">
        <p>To the fullest extent permitted by law, [Operator name] is not liable for any loss or damage arising from your use of, or reliance on, the Service or its results, including security incidents, data loss or business interruption. Nothing in these Terms excludes liability that cannot be excluded by law.</p>
      </LegalSection>

      <LegalSection title="8. Suspension and termination">
        <p>We may suspend or close accounts that breach these Terms. You may stop using the Service and delete your account at any time.</p>
      </LegalSection>

      <LegalSection title="9. Changes and governing law">
        <p>We may update these Terms; the date above shows the latest version. Continued use after a change means you accept it. These Terms are governed by the laws of [Jurisdiction].</p>
      </LegalSection>
    </LegalPage>
  );
}
