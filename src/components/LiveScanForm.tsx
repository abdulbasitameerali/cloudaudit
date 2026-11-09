"use client";
import { AlertTriangle, CloudCog, Copy, Download, ExternalLink, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { FieldError, Input, Label } from "./ui/input";
import { cn } from "./ui/utils";

type Setup = { enabled: false; needsVerification?: boolean } | { enabled: true; accountId: string; externalId: string; templateUrl: string; quickCreateUrl: string | null };
type Method = "role" | "keys";

function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border bg-background px-3 py-2 text-xs">{shown ? value : "•".repeat(24)}</code>
        {secret && <Button type="button" variant="ghost" size="sm" onClick={() => setShown((s) => !s)}>{shown ? "Hide" : "Show"}</Button>}
        <Button type="button" variant="outline" size="icon" aria-label={`Copy ${label}`}
          onClick={() => navigator.clipboard.writeText(value).then(() => toast.success(`${label} copied`), () => toast.error("Copy failed"))}>
          <Copy />
        </Button>
      </div>
    </div>
  );
}

/**
 * Live AWS scan form. Role (recommended) needs no secrets; keys are the fallback and are used once
 * unless the user ticks "save".
 */
export function LiveScanForm({ busy, errors, onSubmit }: {
  busy: boolean;
  errors: Record<string, string>;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [method, setMethod] = useState<Method>("role");

  useEffect(() => {
    fetch("/api/connections/aws/setup")
      .then((r) => (r.ok ? r.json() : { enabled: false, needsVerification: r.status === 403 }))
      .then((s: Setup) => { setSetup(s); if (!s.enabled) setMethod("keys"); })
      .catch(() => { setSetup({ enabled: false }); setMethod("keys"); });
  }, []);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    onSubmit({ ...Object.fromEntries(fd), method, saveKeys: fd.get("saveKeys") === "on", allRegions: fd.get("allRegions") === "on" });
  }

  const roleAvailable = setup?.enabled === true;
  const option = (m: Method, title: string, text: string, disabled = false) => (
    <button type="button" disabled={disabled} onClick={() => setMethod(m)} aria-pressed={method === m}
      className={cn("flex-1 rounded-lg border p-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        method === m ? "border-primary bg-primary/10" : "hover:border-primary/50")}>
      <p className="font-semibold">{title}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{text}</p>
    </button>
  );

  if (setup && !setup.enabled && setup.needsVerification) {
    return (
      <div className="flex gap-3 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-medium" />
        <p><span className="font-semibold">Verify your email first.</span> <span className="text-muted-foreground">Live scans connect to a real cloud account, so they need a verified email. Use the link we emailed you, or resend it from the banner above.</span></p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row">
        {option("role", "IAM role (recommended)", roleAvailable ? "No secrets shared. Revoke any time." : "Not configured on this server", !roleAvailable)}
        {option("keys", "Access keys", "Fallback. Used once unless you save them.")}
      </div>

      {method === "role" && setup?.enabled && (
        <div className="space-y-4">
          <ol className="space-y-3 rounded-lg border bg-background p-4 text-sm">
            <li>
              <span className="font-semibold">1. Create the read-only role</span> in your AWS account with our CloudFormation template.
              It grants only the AWS-managed <code>SecurityAudit</code> policy.
              <div className="mt-2 flex flex-wrap gap-2">
                {setup.quickCreateUrl && (
                  <Button asChild size="sm"><a href={setup.quickCreateUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Launch in AWS console</a></Button>
                )}
                <Button asChild size="sm" variant="outline"><a href={setup.templateUrl} download="cloudaudit-role.yaml"><Download /> Download template</a></Button>
              </div>
            </li>
            <li><span className="font-semibold">2. Use these values</span> as the stack parameters:</li>
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <CopyField label="CloudAudit account ID" value={setup.accountId} />
            <CopyField label="External ID" value={setup.externalId} secret />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="roleArn">3. Role ARN (from the stack&apos;s Outputs tab)</Label>
            <Input id="roleArn" name="roleArn" autoComplete="off" spellCheck={false} placeholder="arn:aws:iam::123456789012:role/CloudAuditReadOnly"
              className="font-mono" aria-invalid={!!errors.roleArn} aria-describedby="role-error" />
            <FieldError id="role-error">{errors.roleArn}</FieldError>
          </div>
        </div>
      )}

      {method === "keys" && (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-medium" />
            <p className="text-muted-foreground">
              Use an IAM user with only the <code className="text-foreground">SecurityAudit</code> policy. Long-lived keys are riskier than a role:
              {roleAvailable ? " prefer the role option above." : " rotate them after scanning."}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="accessKeyId">Access key ID</Label>
            <Input id="accessKeyId" name="accessKeyId" autoComplete="off" spellCheck={false} placeholder="AKIA…" className="font-mono"
              aria-invalid={!!errors.accessKeyId} aria-describedby="ak-error" />
            <FieldError id="ak-error">{errors.accessKeyId}</FieldError>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="secretAccessKey">Secret access key</Label>
            <Input id="secretAccessKey" name="secretAccessKey" type="password" autoComplete="off" className="font-mono"
              aria-invalid={!!errors.secretAccessKey} aria-describedby="sk-error" />
            <FieldError id="sk-error">{errors.secretAccessKey}</FieldError>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="saveKeys" className="mt-1" />
            <span>Save these keys for future scans <span className="text-muted-foreground">(stored encrypted with AES-256-GCM; delete them any time in Settings)</span></span>
          </label>
        </div>
      )}

      <div className="space-y-1.5">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="allRegions" defaultChecked className="mt-1" />
          <span>Scan every enabled region <span className="text-muted-foreground">(recommended: forgotten resources often live in other regions)</span></span>
        </label>
        <Label htmlFor="region">Region (used when not scanning every region)</Label>
        <Input id="region" name="region" defaultValue="us-east-1" className="font-mono sm:w-60" aria-invalid={!!errors.region} aria-describedby="region-error" />
        <FieldError id="region-error">{errors.region}</FieldError>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {method === "role" ? <ShieldCheck className="size-3.5" /> : <KeyRound className="size-3.5" />} Read-only: scans S3, EC2, RDS and IAM.
        </p>
        <Button disabled={busy || setup === null} size="lg">
          {busy ? <Loader2 className="animate-spin" /> : <CloudCog />} {busy ? "Scanning AWS…" : "Run live scan"}
        </Button>
      </div>
    </form>
  );
}
