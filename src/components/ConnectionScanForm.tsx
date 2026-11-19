"use client";
import { CloudCog, Loader2, Play, Plus, ShieldCheck, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { FieldError, Input, Label } from "./ui/input";
import { cn, errMsg, fieldErrors } from "./ui/utils";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "password" | "textarea" | "number";
  placeholder?: string;
  hint?: string;
  defaultValue?: string;
  /** Lets the user load the value from a local file (read in the browser, sent as text). */
  fileAccept?: string;
}

export interface ProviderDef {
  /** API path segment: POST /api/connections/<id> */
  id: "gcp" | "azure" | "ssh";
  name: string;
  /** What a scan reads, shown under the form. */
  scope: string;
  guide: React.ReactNode;
  fields: FieldDef[];
}

type Connection = { id: string; provider: string; label: string | null; keyHint: string | null; hostKeyFingerprint: string | null; createdAt: string; _count: { scans: number } };

/** The server asks the user to confirm something (e.g. an SSH host key) before saving. */
type Confirm = { field: string; value: string; message: string };

/**
 * Live scan for a provider that uses saved connections (Google Cloud, Azure, SSH): pick a saved
 * connection and scan it, or add one (checked by the server before it's saved) and scan it straight away.
 */
export function ConnectionScanForm({ provider, busy, onScan }: { provider: ProviderDef; busy: boolean; onScan: (credentialId: string) => void }) {
  const [items, setItems] = useState<Connection[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    setItems(null);
    setAdding(false);
    setConfirm(null);
    setErrors({});
    fetch("/api/connections")
      .then((r) => r.json())
      .then((b) => {
        const mine = (b.connections ?? []).filter((c: Connection) => c.provider === provider.id);
        setItems(mine);
        if (mine.length === 0) setAdding(true);
      })
      .catch(() => { setItems([]); setAdding(true); });
  }, [provider.id]);

  async function save(extra: Record<string, string> = {}) {
    if (!formRef.current) return;
    const values = { ...Object.fromEntries(new FormData(formRef.current)), ...extra };
    setSaving(true);
    setErrors({});
    const res = await fetch(`/api/connections/${provider.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setSaving(false);
    if (res?.status === 409 && body?.error?.code === "CONFIRM_REQUIRED") return setConfirm(body.error.details.confirm as Confirm);
    if (!res?.ok) {
      setErrors(fieldErrors(body));
      return toast.error(errMsg(body, res ? "Could not connect" : "Network error, please try again"));
    }
    setConfirm(null);
    toast.success("Connection checked and saved");
    setItems((list) => [body.connection, ...(list ?? []).filter((c) => c.id !== body.connection.id)]);
    setAdding(false);
    onScan(body.connection.id);
  }

  async function loadFile(field: string, file: File | undefined) {
    if (!file || !formRef.current) return;
    if (file.size > 20_000) return toast.error("That file is too large to be a key file");
    const el = formRef.current.elements.namedItem(field) as HTMLTextAreaElement | null;
    if (el) el.value = await file.text();
  }

  if (items === null) {
    return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading connections…</p>;
  }

  return (
    <div className="space-y-5">
      {items.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Saved {provider.name} connections</p>
          <ul className="divide-y rounded-lg border">
            {items.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-3 text-sm">
                <ShieldCheck className="size-4 shrink-0 text-good" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs">{c.label ?? provider.name}</p>
                  <p className="text-xs text-muted-foreground">{c._count.scans} scan{c._count.scans === 1 ? "" : "s"} · added {new Date(c.createdAt).toLocaleDateString()}</p>
                </div>
                <Button size="sm" disabled={busy} onClick={() => onScan(c.id)}>
                  {busy ? <Loader2 className="animate-spin" /> : <Play />} Scan
                </Button>
              </li>
            ))}
          </ul>
          {!adding && <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Plus /> Add another</Button>}
        </div>
      )}

      {adding && (
        <form ref={formRef} noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="rounded-lg border bg-background p-4 text-sm">{provider.guide}</div>
          {provider.fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`f-${f.name}`}>{f.label}</Label>
                {f.fileAccept && (
                  <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-primary hover:underline">
                    <Upload className="size-3.5" /> Load from file
                    <input type="file" accept={f.fileAccept} className="sr-only" onChange={(e) => loadFile(f.name, e.target.files?.[0])} />
                  </label>
                )}
              </div>
              {f.type === "textarea" ? (
                <textarea id={`f-${f.name}`} name={f.name} rows={6} spellCheck={false} autoComplete="off" placeholder={f.placeholder} defaultValue={f.defaultValue}
                  aria-invalid={!!errors[f.name]} aria-describedby={`e-${f.name}`}
                  className={cn("w-full rounded-md border bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring", errors[f.name] && "border-critical")} />
              ) : (
                <Input id={`f-${f.name}`} name={f.name} type={f.type ?? "text"} autoComplete="off" spellCheck={false} placeholder={f.placeholder} defaultValue={f.defaultValue}
                  className="font-mono" aria-invalid={!!errors[f.name]} aria-describedby={`e-${f.name}`} />
              )}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
              <FieldError id={`e-${f.name}`}>{errors[f.name]}</FieldError>
            </div>
          ))}

          {confirm && (
            <div className="space-y-3 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
              <p>{confirm.message}</p>
              <code className="block break-all rounded border bg-background px-3 py-2 text-xs">{confirm.value}</code>
              <div className="flex gap-2">
                <Button type="button" size="sm" disabled={saving} onClick={() => save({ [confirm.field]: confirm.value })}>Yes, it matches</Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /> Read-only: {provider.scope}</p>
            <div className="flex gap-2">
              {items.length > 0 && <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>}
              <Button disabled={saving || busy || !!confirm} size="lg">
                {saving || busy ? <Loader2 className="animate-spin" /> : <CloudCog />} {saving ? "Checking…" : "Save and scan"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
