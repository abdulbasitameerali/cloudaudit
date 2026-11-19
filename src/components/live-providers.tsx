import type { ProviderDef } from "./ConnectionScanForm";

const Cmd = ({ children }: { children: string }) => (
  <pre className="mt-2 overflow-x-auto rounded-md border bg-muted/40 p-3 text-xs leading-relaxed"><code>{children}</code></pre>
);

export const GCP: ProviderDef = {
  id: "gcp",
  name: "Google Cloud",
  scope: "Cloud Storage, Compute firewalls and disks, Cloud SQL and project IAM.",
  guide: (
    <ol className="space-y-3">
      <li>
        <span className="font-semibold">1. Create a read-only service account</span> in Cloud Shell (replace <code>PROJECT_ID</code>):
        <Cmd>{`gcloud iam service-accounts create cloudaudit --project PROJECT_ID
for ROLE in roles/viewer roles/iam.securityReviewer; do
  gcloud projects add-iam-policy-binding PROJECT_ID \\
    --member "serviceAccount:cloudaudit@PROJECT_ID.iam.gserviceaccount.com" --role $ROLE
done
gcloud iam service-accounts keys create cloudaudit-key.json \\
  --iam-account cloudaudit@PROJECT_ID.iam.gserviceaccount.com`}</Cmd>
      </li>
      <li>
        <span className="font-semibold">2. Paste or load <code>cloudaudit-key.json</code></span> below. It&apos;s stored encrypted (AES-256-GCM) and never shown again.
        Delete the key in Google Cloud (IAM → Service accounts → Keys) to revoke access at any time.
      </li>
    </ol>
  ),
  fields: [
    { name: "keyJson", label: "Service-account key (JSON)", type: "textarea", placeholder: '{ "type": "service_account", "project_id": "…", … }', fileAccept: ".json,application/json" },
  ],
};

/** Providers that scan through saved connections, in picker order (AWS has its own form). */
export const CONNECTION_PROVIDERS: ProviderDef[] = [GCP];
