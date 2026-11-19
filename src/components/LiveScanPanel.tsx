"use client";
import { useState } from "react";
import { ConnectionScanForm } from "./ConnectionScanForm";
import { LiveScanForm } from "./LiveScanForm";
import { CONNECTION_PROVIDERS } from "./live-providers";
import { cn } from "./ui/utils";

const TABS = [{ id: "aws", name: "AWS" }, ...CONNECTION_PROVIDERS.map((p) => ({ id: p.id, name: p.name }))];

/** Live scan: choose a provider, then its own form. */
export function LiveScanPanel({ busy, errors, onSubmit }: {
  busy: boolean;
  errors: Record<string, string>;
  onSubmit: (body: Record<string, unknown>) => void;
}) {
  const [tab, setTab] = useState("aws");
  const provider = CONNECTION_PROVIDERS.find((p) => p.id === tab);

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Cloud provider" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn("rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === t.id ? "border-primary bg-primary text-primary-foreground" : "hover:border-primary/50")}>
            {t.name}
          </button>
        ))}
      </div>
      {provider ? (
        <ConnectionScanForm provider={provider} busy={busy} onScan={(credentialId) => onSubmit({ method: "connection", credentialId })} />
      ) : (
        <LiveScanForm busy={busy} errors={errors} onSubmit={onSubmit} />
      )}
    </div>
  );
}
