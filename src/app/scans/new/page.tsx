"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const MAX = 2 * 1024 * 1024;

type ApiErr = { error?: { message?: string; details?: { message: string }[] } } | null;
const errMsg = (b: ApiErr, fallback: string) => b?.error?.details?.[0]?.message ?? b?.error?.message ?? fallback;

export default function NewScan() {
  const router = useRouter();
  const [mode, setMode] = useState<"config" | "live">("config");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(req: Promise<Response>) {
    setBusy(true);
    setError(null);
    const res = await req.catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setError(errMsg(body, "Scan failed"));
    router.push(`/scans/${body.scan.id}`);
  }

  function onConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Choose a file first");
    if (file.size > MAX) return setError("File must be 2MB or smaller");
    const fd = new FormData();
    fd.append("file", file);
    submit(fetch("/api/scans/config", { method: "POST", body: fd }));
  }

  function onLive(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    submit(
      fetch("/api/scans/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(fd)),
      }),
    );
  }

  const tab = (m: typeof mode, label: string) => (
    <button
      type="button"
      onClick={() => { setMode(m); setError(null); }}
      className={`rounded-t px-4 py-2 text-sm font-medium ${mode === m ? "border border-b-white bg-white text-indigo-700" : "text-slate-500"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">New scan</h1>
      <div>
        <div className="-mb-px flex gap-1">{tab("config", "Config file")}{tab("live", "Live AWS")}</div>
        <div className="rounded-b-lg rounded-tr-lg border bg-white p-6 shadow-sm">
          {mode === "config" ? (
            <form onSubmit={onConfig} className="space-y-4">
              <p className="text-sm text-slate-600">
                Upload a Terraform file (<code>.tf</code>, AWS resources), a GCP Cloud Asset Inventory export (<code>.json</code>)
                or an Azure ARM template (<code>.json</code>). Max 2MB. Files are parsed in memory and not stored.
              </p>
              <input
                type="file"
                accept=".tf,.json"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm file:mr-4 file:rounded file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-indigo-700"
              />
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <button disabled={busy || !file} className="rounded bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
                {busy ? "Scanning…" : "Run scan"}
              </button>
            </form>
          ) : (
            <form onSubmit={onLive} className="space-y-4">
              <p className="text-sm text-slate-600">
                Use keys for an IAM user with only the AWS-managed <code>SecurityAudit</code> policy. CloudAudit only calls
                read APIs (List / Get / Describe). Keys are encrypted with AES-256-GCM before they are stored.
              </p>
              <label className="block text-sm">Access key ID
                <input name="accessKeyId" required autoComplete="off" className="mt-1 w-full rounded border px-3 py-2 font-mono" />
              </label>
              <label className="block text-sm">Secret access key
                <input name="secretAccessKey" type="password" required autoComplete="off" className="mt-1 w-full rounded border px-3 py-2 font-mono" />
              </label>
              <label className="block text-sm">Region
                <input name="region" defaultValue="us-east-1" required className="mt-1 w-full rounded border px-3 py-2" />
              </label>
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <button disabled={busy} className="rounded bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">
                {busy ? "Scanning AWS…" : "Run live scan"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
