import { AlertTriangle, ArrowLeft, CheckCircle2, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { getScan } from "@/lib/server/scans";
import { ScoreGauge } from "@/components/ScoreGauge";
import { ScanProgress } from "@/components/ScanProgress";
import { SEVERITIES, SeverityBadge, type SeverityName } from "@/components/SeverityBadge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import { ADVISORY_DISCLAIMER } from "@/components/LegalPage";

export const dynamic = "force-dynamic";

export default async function ScanResult({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const scan = await getScan(userId, (await params).id);
  if (!scan) notFound();

  const counts: Record<SeverityName, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of scan.findings) counts[f.severity]++;
  const title = scan.fileName ?? (scan.mode === "LIVE" ? `Live ${scan.provider.toUpperCase()} account` : "Scan");

  return (
    <div className="space-y-6">
      <Link href="/scans" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Scan history</Link>

      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <Card className="flex flex-col items-center justify-center p-6">
          <ScoreGauge score={scan.score} size={170} />
          <p className="mt-3 text-xs text-muted-foreground">Security score</p>
        </Card>
        <Card className="p-6">
          <h1 className="break-all text-xl font-semibold tracking-tight">{title}</h1>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="rounded border px-1.5 font-mono text-xs uppercase leading-5">{scan.provider}</span>
            <span>{scan.mode === "LIVE" ? "Live scan" : "Config scan"}</span>
            <span>{scan.resourceCount} resources checked</span>
            {scan.regions.length > 0 && <span title={scan.regions.join(", ")}>{scan.regions.length === 1 ? scan.regions[0] : `${scan.regions.length} regions`}</span>}
            <span>{scan.createdAt.toLocaleString()}</span>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SEVERITIES.map((s) => (
              <div key={s} className="rounded-lg border bg-background p-3">
                <SeverityBadge severity={s} />
                <div className="mt-2 text-2xl font-bold tabular-nums">{counts[s]}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {scan.status === "RUNNING" && scan.progress && (
        <ScanProgress finished={scan.progress.finished} total={scan.progress.total} regions={scan.regions.length} />
      )}
      {scan.status === "FAILED" && (
        <p role="alert" className="flex items-center gap-2 rounded-lg border border-critical/30 bg-critical/10 p-4 text-sm text-critical">
          <AlertTriangle className="size-4" /> This scan failed. Check the keys and try again.
        </p>
      )}
      {scan.warnings.length > 0 && (
        <ul className="space-y-1 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
          {scan.warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-medium" />{w}</li>)}
        </ul>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Findings <span className="text-muted-foreground">({scan.findings.length})</span></h2>
        {scan.findings.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No misconfigurations found" description="Every resource passed all 10 rules. Nice work." />
        ) : (
          <div className="space-y-3">
            {scan.findings.map((f) => (
              <Card key={f.id} className="p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={f.severity} />
                  <span className="font-semibold">{f.title}</span>
                  <span className="ml-auto font-mono text-xs text-muted-foreground">{f.ruleId}</span>
                </div>
                <code className="mt-2 block break-all text-xs text-muted-foreground">{f.resourceId}</code>
                <p className="mt-3 text-sm">{f.description}</p>
                <div className="mt-3 flex gap-2 rounded-md border border-good/30 bg-good/10 p-3 text-sm">
                  <Wrench className="mt-0.5 size-4 shrink-0 text-good" />
                  <p><span className="font-semibold text-good">Fix: </span>{f.remediation}</p>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <footer className="border-t pt-4 text-xs text-muted-foreground">
        {ADVISORY_DISCLAIMER} See the <Link href="/terms" className="underline hover:text-foreground">Terms of Service</Link>.
      </footer>
    </div>
  );
}
