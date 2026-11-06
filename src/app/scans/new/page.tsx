"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const MAX = 2 * 1024 * 1024;

export default function NewScan() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Choose a file first");
    if (file.size > MAX) return setError("File must be 2MB or smaller");
    setBusy(true);
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/scans/config", { method: "POST", body: fd });
    const body = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) return setError(body?.error?.details?.[0]?.message ?? body?.error?.message ?? "Scan failed");
    router.push(`/scans/${body.scan.id}`);
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">New config scan</h1>
      <form onSubmit={onSubmit} className="space-y-4 rounded-lg border bg-white p-6 shadow-sm">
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
    </div>
  );
}
