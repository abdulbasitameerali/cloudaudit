"use client";
import { KeyRound, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { errMsg } from "./ui/utils";

type Connection = {
  id: string; provider: "aws" | "gcp" | "azure" | "ssh"; type: string; roleArn: string | null; keyHint: string | null; label: string | null;
  region: string; createdAt: string; _count: { scans: number };
};

const PROVIDER_NAME = { aws: "AWS", gcp: "Google Cloud", azure: "Azure", ssh: "SSH" } as const;

function describe(c: Connection): string {
  if (c.type === "ROLE") return c.roleArn ?? "AWS role";
  if (c.provider === "aws") return `Access key …${c.keyHint}`;
  return `${PROVIDER_NAME[c.provider]} · ${c.label ?? ""}`;
}

export function ConnectionsCard() {
  const [items, setItems] = useState<Connection[] | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/connections").then((r) => r.json()).then((b) => setItems(b.connections ?? [])).catch(() => setItems([]));
  }, []);

  async function remove(c: Connection) {
    const what = c.type === "ROLE" ? "this role connection" : c.provider === "aws" ? "these saved access keys" : `this ${PROVIDER_NAME[c.provider]} connection and its stored key`;
    if (!confirm(`Delete ${what}? Past scan results are kept.`)) return;
    setDeleting(c.id);
    const res = await fetch(`/api/connections/${c.id}`, { method: "DELETE" }).catch(() => null);
    setDeleting(null);
    if (!res?.ok) return toast.error(errMsg(res ? await res.json().catch(() => null) : null, "Could not delete"));
    setItems((list) => list?.filter((x) => x.id !== c.id) ?? null);
    toast.success(c.type === "ROLE" ? "Role connection removed" : c.provider === "aws" ? "Saved keys deleted" : "Connection and stored key deleted");
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex gap-3">
          <KeyRound className="size-5 text-primary" />
          <div>
            <CardTitle>Cloud connections</CardTitle>
            <CardDescription>
              AWS roles store only the role ARN. Saved keys (AWS, Google Cloud, Azure, SSH) are encrypted with AES-256-GCM. Deleting here removes the stored key; also revoke it at the provider (CloudFormation stack, service-account key, app secret, or the server&apos;s authorized_keys).
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {items === null ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No saved connections. Keys used for a one-off scan are never stored.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {items.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-3 text-sm">
                {c.type === "ROLE" ? <ShieldCheck className="size-4 shrink-0 text-good" /> : <KeyRound className="size-4 shrink-0 text-medium" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-xs">{describe(c)}</p>
                  <p className="text-xs text-muted-foreground">{c.provider === "aws" ? `${c.region} · ` : ""}{c._count.scans} scan{c._count.scans === 1 ? "" : "s"} · added {new Date(c.createdAt).toLocaleDateString()}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete connection" disabled={deleting === c.id} onClick={() => remove(c)}>
                  {deleting === c.id ? <Loader2 className="animate-spin" /> : <Trash2 />}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
