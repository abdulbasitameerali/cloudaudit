"use client";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Shown while a live scan's background jobs run. Re-renders the server page every 2s until it finishes. */
export function ScanProgress({ finished, total, regions }: { finished: number; total: number; regions: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 2000);
    return () => clearInterval(t);
  }, [router]);

  const pct = total ? Math.round((finished / total) * 100) : 0;
  return (
    <div role="status" aria-live="polite" className="space-y-3 rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm">
      <p className="flex items-center gap-2 font-medium">
        <Loader2 className="size-4 animate-spin text-primary" />
        Scanning {regions > 1 ? `${regions} regions` : "your account"}… {finished} of {total} parts done
      </p>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">You can leave this page; the scan keeps running and appears in your history.</p>
    </div>
  );
}
