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

export const AZURE: ProviderDef = {
  id: "azure",
  name: "Azure",
  scope: "Storage accounts, network security groups, Azure SQL and PostgreSQL/MySQL flexible servers, in every subscription it can read.",
  guide: (
    <ol className="space-y-3">
      <li>
        <span className="font-semibold">1. Create a read-only service principal</span> in Azure Cloud Shell (replace <code>SUBSCRIPTION_ID</code>; repeat <code>--scopes</code> for more subscriptions):
        <Cmd>{`az ad sp create-for-rbac --name cloudaudit-reader \\
  --role Reader --scopes /subscriptions/SUBSCRIPTION_ID`}</Cmd>
      </li>
      <li>
        <span className="font-semibold">2. Copy the output</span> into the fields below: <code>tenant</code> → Tenant ID, <code>appId</code> → Client ID, <code>password</code> → Client secret.
        The secret is stored encrypted (AES-256-GCM). Delete the app registration in Microsoft Entra ID to revoke access.
      </li>
    </ol>
  ),
  fields: [
    { name: "tenantId", label: "Tenant ID", placeholder: "00000000-0000-0000-0000-000000000000" },
    { name: "clientId", label: "Client ID (appId)", placeholder: "00000000-0000-0000-0000-000000000000" },
    { name: "clientSecret", label: "Client secret (password)", type: "password" },
  ],
};

/** Providers that scan through saved connections, in picker order (AWS has its own form). */
export const CONNECTION_PROVIDERS: ProviderDef[] = [GCP, AZURE];
