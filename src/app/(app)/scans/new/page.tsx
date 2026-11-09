"use client";
import { AlertTriangle, CloudCog, FileCode2, FileUp, KeyRound, Loader2, ShieldCheck, Sparkles, UploadCloud, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, errMsg, fieldErrors } from "@/components/ui/utils";

const MAX = 2 * 1024 * 1024;
type Provider = "aws" | "gcp" | "azure" | "unknown";

const SAMPLES = [
  { file: "aws-misconfigured.tf", label: "AWS Terraform", provider: "aws" as const },
  { file: "gcp-misconfigured.json", label: "GCP asset export", provider: "gcp" as const },
  { file: "azure-misconfigured.json", label: "Azure ARM template", provider: "azure" as const },
];

const PROVIDER_LABEL: Record<Provider, string> = { aws: "AWS · Terraform", gcp: "GCP · Cloud Asset Inventory", azure: "Azure · ARM template", unknown: "Unrecognised format" };
const PROVIDER_STYLE: Record<Provider, string> = {
  aws: "bg-high/15 text-high", gcp: "bg-low/15 text-low", azure: "bg-primary/15 text-primary", unknown: "bg-muted text-muted-foreground",
};

/** Client-side guess for display only; the server does the real detection. */
async function detectProvider(file: File): Promise<Provider> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".tf")) return "aws";
  if (!name.endsWith(".json")) return "unknown";
  const text = (await file.text()).slice(0, 4000);
  if (/deploymentTemplate|Microsoft\.[A-Za-z]+\//.test(text)) return "azure";
  if (/assetType|googleapis\.com/.test(text)) return "gcp";
  return "unknown";
}

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

export default function NewScan() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [liveErrors, setLiveErrors] = useState<Record<string, string>>({});

  async function pick(f: File | null | undefined) {
    setFileError(null);
    if (!f) return;
    if (!/\.(tf|json)$/i.test(f.name)) return setFileError("Only .tf and .json files are supported");
    if (f.size > MAX) return setFileError("File must be 2MB or smaller");
    setFile(f);
    setProvider(await detectProvider(f));
  }

  async function loadSample(name: string) {
    const res = await fetch(`/samples/${name}`).catch(() => null);
    if (!res?.ok) return toast.error("Could not load sample file");
    await pick(new File([await res.blob()], name, { type: name.endsWith(".json") ? "application/json" : "text/plain" }));
    toast.info(`Loaded sample ${name}`);
  }

  async function submit(req: Promise<Response>, onFieldErrors?: (e: Record<string, string>) => void) {
    setBusy(true);
    const res = await req.catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    if (!res?.ok) {
      setBusy(false);
      const fe = fieldErrors(body);
      if (onFieldErrors && Object.keys(fe).length) onFieldErrors(fe);
      toast.error(errMsg(body, res ? "Scan failed" : "Network error, please try again"));
      return;
    }
    toast.success(`Scan complete · score ${body.scan.score ?? "—"}`);
    router.push(`/scans/${body.scan.id}`);
  }

  function onConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setFileError("Choose a file first");
    const fd = new FormData();
    fd.append("file", file);
    submit(fetch("/api/scans/config", { method: "POST", body: fd }), (fe) => setFileError(fe.file ?? Object.values(fe)[0]));
  }

  function onLive(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLiveErrors({});
    const fd = new FormData(e.currentTarget);
    submit(
      fetch("/api/scans/live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(fd)) }),
      setLiveErrors,
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="New scan" description="Scan an infrastructure config file or a live AWS account." />

      <Tabs defaultValue="config">
        <TabsList className="grid w-full grid-cols-2 sm:w-96">
          <TabsTrigger value="config"><FileCode2 /> Config upload</TabsTrigger>
          <TabsTrigger value="live"><CloudCog /> Live AWS</TabsTrigger>
        </TabsList>

        <TabsContent value="config">
          <Card className="p-5 sm:p-6">
            <form onSubmit={onConfig} className="space-y-5">
              <div
                role="button"
                tabIndex={0}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]); }}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  drag && "border-primary bg-primary/10",
                  fileError && "border-critical/60",
                )}
              >
                <span className="grid size-12 place-items-center rounded-full bg-primary/15 text-primary"><UploadCloud className="size-6" /></span>
                <div>
                  <p className="font-medium">Drop a config file here, or <span className="text-primary">browse</span></p>
                  <p className="mt-1 text-xs text-muted-foreground">Terraform <code>.tf</code> · GCP asset export <code>.json</code> · Azure ARM <code>.json</code> · max 2MB</p>
                </div>
                <input ref={inputRef} type="file" accept=".tf,.json" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
              </div>

              {file && (
                <div className="flex items-center gap-3 rounded-lg border bg-background p-3">
                  <FileUp className="size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{file.name}</p>
                    <p className="text-xs text-muted-foreground">{fmtSize(file.size)}</p>
                  </div>
                  {provider && <span className={cn("hidden rounded-full px-2.5 py-1 text-xs font-medium sm:inline", PROVIDER_STYLE[provider])}>{PROVIDER_LABEL[provider]}</span>}
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove file" onClick={() => { setFile(null); setProvider(null); }}><X /></Button>
                </div>
              )}
              {file && provider && <span className={cn("inline-block rounded-full px-2.5 py-1 text-xs font-medium sm:hidden", PROVIDER_STYLE[provider])}>{PROVIDER_LABEL[provider]}</span>}
              <FieldError id="file-error">{fileError ?? undefined}</FieldError>

              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Sparkles className="size-3.5" /> Try a sample file</p>
                <div className="flex flex-wrap gap-2">
                  {SAMPLES.map((s) => (
                    <Button key={s.file} type="button" variant="outline" size="sm" onClick={() => loadSample(s.file)}>
                      <span className={cn("size-2 rounded-full", s.provider === "aws" ? "bg-high" : s.provider === "gcp" ? "bg-low" : "bg-primary")} />
                      {s.label}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">Files are parsed in memory and never stored.</p>
                <Button disabled={busy || !file} size="lg">
                  {busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {busy ? "Scanning…" : "Run scan"}
                </Button>
              </div>
            </form>
          </Card>
        </TabsContent>

        <TabsContent value="live">
          <Card className="p-5 sm:p-6">
            <div className="mb-5 flex gap-3 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-medium" />
              <div>
                <p className="font-semibold">Use read-only credentials</p>
                <p className="mt-1 text-muted-foreground">
                  Create an IAM user with only the AWS-managed <code className="text-foreground">SecurityAudit</code> policy. CloudAudit only calls
                  List / Get / Describe APIs, and keys are encrypted with AES-256-GCM before they are stored.
                </p>
              </div>
            </div>
            <form onSubmit={onLive} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="accessKeyId">Access key ID</Label>
                <Input id="accessKeyId" name="accessKeyId" autoComplete="off" spellCheck={false} placeholder="AKIA…" className="font-mono"
                  aria-invalid={!!liveErrors.accessKeyId} aria-describedby="ak-error" />
                <FieldError id="ak-error">{liveErrors.accessKeyId}</FieldError>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="secretAccessKey">Secret access key</Label>
                <Input id="secretAccessKey" name="secretAccessKey" type="password" autoComplete="off" className="font-mono"
                  aria-invalid={!!liveErrors.secretAccessKey} aria-describedby="sk-error" />
                <FieldError id="sk-error">{liveErrors.secretAccessKey}</FieldError>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="region">Region</Label>
                <Input id="region" name="region" defaultValue="us-east-1" className="font-mono sm:w-60"
                  aria-invalid={!!liveErrors.region} aria-describedby="region-error" />
                <FieldError id="region-error">{liveErrors.region}</FieldError>
              </div>
              <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><KeyRound className="size-3.5" /> Scans S3, EC2, RDS and IAM.</p>
                <Button disabled={busy} size="lg">
                  {busy ? <Loader2 className="animate-spin" /> : <CloudCog />} {busy ? "Scanning AWS…" : "Run live scan"}
                </Button>
              </div>
            </form>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
