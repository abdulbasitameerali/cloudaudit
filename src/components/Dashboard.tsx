"use client";
import { AlertTriangle, ArrowRight, FileSearch, PlusCircle, Server, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { toast } from "sonner";
import { ScoreGauge } from "./ScoreGauge";
import { SEVERITIES, SEVERITY_COLOR, scoreColor, type SeverityName } from "./SeverityBadge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { EmptyState, PageHeader, Skeleton } from "./ui/misc";
import { cn, errMsg } from "./ui/utils";

/** Shape of GET /api/scans items (dates arrive as ISO strings). */
export type ScanSummary = {
  id: string; mode: "CONFIG" | "LIVE"; provider: string; status: string; score: number | null;
  fileName: string | null; resourceCount: number; createdAt: string; _count: { findings: number };
};
type ScanDetail = ScanSummary & { findings: { severity: SeverityName }[] };

const fmtDate = (s: string) => new Date(s).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const fmtDateTime = (s: string) => new Date(s).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const scanName = (s: Pick<ScanSummary, "fileName" | "mode" | "provider">) => s.fileName ?? (s.mode === "LIVE" ? `Live ${s.provider.toUpperCase()} account` : "Scan");

const tooltipStyle = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" };

export function Dashboard() {
  const [scans, setScans] = useState<ScanSummary[] | null>(null);
  const [latest, setLatest] = useState<ScanDetail | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/scans").catch(() => null);
      const body = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) { setFailed(true); toast.error(errMsg(body, "Could not load scans")); return; }
      const list: ScanSummary[] = body.scans;
      setScans(list);
      setTotal(body.total ?? list.length);
      const last = list.find((s) => s.status === "COMPLETED");
      if (!last) return setLatest(null);
      // Severity breakdown isn't in the list response, so fetch the latest scan's detail (see UI_NEEDS.md).
      const r2 = await fetch(`/api/scans/${last.id}`).catch(() => null);
      const b2 = r2 ? await r2.json().catch(() => null) : null;
      setLatest(r2?.ok ? b2.scan : null);
    })();
  }, []);

  const completed = useMemo(() => (scans ?? []).filter((s) => s.status === "COMPLETED" && s.score !== null), [scans]);
  const trend = useMemo(() => completed.slice(0, 20).reverse().map((s) => ({ date: fmtDate(s.createdAt), score: s.score, name: scanName(s) })), [completed]);
  const sevData = useMemo(() => {
    const c: Record<SeverityName, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    latest?.findings.forEach((f) => c[f.severity]++);
    return SEVERITIES.map((s) => ({ name: s, value: c[s] }));
  }, [latest]);
  const totalFindings = sevData.reduce((a, b) => a + b.value, 0);
  const latestScore = completed[0]?.score ?? null;
  const delta = completed.length > 1 ? (completed[0].score ?? 0) - (completed[1].score ?? 0) : null;

  const header = (
    <PageHeader title="Dashboard" description="Security posture across your recent scans."
      action={<Button asChild><Link href="/scans/new"><PlusCircle /> New scan</Link></Button>} />
  );

  if (failed) return <div className="space-y-6">{header}<EmptyState icon={AlertTriangle} title="Could not load your scans" description="Check your connection and refresh the page." /></div>;

  if (scans === null) {
    return (
      <div className="space-y-6">
        {header}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}</div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (scans.length === 0) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState icon={FileSearch} title="No scans yet" description="Upload a Terraform, GCP or Azure config, or connect read-only AWS keys, to see your security score here."
          action={<Button asChild><Link href="/scans/new">Run your first scan <ArrowRight /></Link></Button>} />
      </div>
    );
  }

  const stats = [
    { label: "Latest score", value: latestScore ?? "—", cls: scoreColor(latestScore), icon: ShieldAlert,
      sub: delta === null ? "First scan" : <span className={cn("inline-flex items-center gap-1", delta >= 0 ? "text-good" : "text-critical")}>{delta >= 0 ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}{delta >= 0 ? "+" : ""}{delta} vs previous</span> },
    { label: "Open findings", value: latest ? totalFindings : "—", cls: "", icon: AlertTriangle, sub: "In latest scan" },
    { label: "Critical", value: latest ? sevData[0].value : "—", cls: "text-critical", icon: ShieldAlert, sub: "Fix these first" },
    { label: "Total scans", value: total, cls: "", icon: Server, sub: `${completed.length} completed recently` },
  ];

  return (
    <div className="space-y-6">
      {header}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, cls, icon: Icon, sub }) => (
          <Card key={label} className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">{label}<Icon className="size-4" /></div>
            <div className={cn("mt-2 text-3xl font-bold tabular-nums", cls)}>{value}</div>
            <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Security score</CardTitle><CardDescription>{completed[0] ? scanName(completed[0]) : "No completed scans"}</CardDescription></CardHeader>
          <CardContent className="flex justify-center py-4"><ScoreGauge score={latestScore} size={190} /></CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Findings by severity</CardTitle><CardDescription>Latest completed scan</CardDescription></CardHeader>
          <CardContent>
            {latest === undefined ? <Skeleton className="mx-auto h-48 w-48 rounded-full" /> : totalFindings === 0 ? (
              <div className="grid h-52 place-items-center text-sm text-good">No misconfigurations found</div>
            ) : (
              <div className="flex items-center gap-4">
                <div className="relative h-52 flex-1">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie data={sevData.filter((d) => d.value > 0)} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="90%" paddingAngle={3} stroke="none">
                        {sevData.filter((d) => d.value > 0).map((d) => <Cell key={d.name} fill={SEVERITY_COLOR[d.name]} />)}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div><div className="text-2xl font-bold">{totalFindings}</div><div className="text-xs text-muted-foreground">findings</div></div>
                  </div>
                </div>
                <ul className="space-y-2 text-sm">
                  {sevData.map((d) => (
                    <li key={d.name} className="flex items-center gap-2">
                      <span className="size-2.5 rounded-sm" style={{ background: SEVERITY_COLOR[d.name] }} />
                      <span className="w-14 capitalize text-muted-foreground">{d.name}</span>
                      <span className="font-semibold tabular-nums">{d.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Score trend</CardTitle><CardDescription>Last {trend.length} completed scans</CardDescription></CardHeader>
          <CardContent className="h-56">
            {trend.length < 2 ? (
              <div className="grid h-full place-items-center text-center text-sm text-muted-foreground">Run another scan to see a trend</div>
            ) : (
              <ResponsiveContainer>
                <LineChart data={trend} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} labelFormatter={(_, p) => p?.[0]?.payload?.name ?? ""} />
                  <Line type="monotone" dataKey="score" stroke="var(--primary)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--primary)" }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div><CardTitle>Recent scans</CardTitle><CardDescription>Your last 5 scans</CardDescription></div>
          <Button asChild variant="ghost" size="sm"><Link href="/scans">View all <ArrowRight /></Link></Button>
        </CardHeader>
        <RecentScansTable scans={scans.slice(0, 5)} />
      </Card>
    </div>
  );
}

export function RecentScansTable({ scans }: { scans: ScanSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-y bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-5 py-2.5 font-medium">Target</th>
            <th className="hidden px-5 py-2.5 font-medium sm:table-cell">Provider</th>
            <th className="hidden px-5 py-2.5 font-medium md:table-cell">Date</th>
            <th className="px-5 py-2.5 font-medium">Findings</th>
            <th className="px-5 py-2.5 text-right font-medium">Score</th>
          </tr>
        </thead>
        <tbody>
          {scans.map((s) => (
            <tr key={s.id} className="border-b last:border-0 hover:bg-muted/40">
              <td className="px-5 py-3">
                <Link href={`/scans/${s.id}`} className="font-medium hover:text-primary">{scanName(s)}</Link>
                <div className="text-xs text-muted-foreground">
                  {s.mode === "LIVE" ? "Live" : "Config"}{s.status === "FAILED" && <span className="ml-2 text-critical">Failed</span>}
                </div>
              </td>
              <td className="hidden px-5 py-3 sm:table-cell"><span className="rounded border px-1.5 py-0.5 font-mono text-xs uppercase">{s.provider}</span></td>
              <td className="hidden px-5 py-3 text-muted-foreground md:table-cell">{fmtDateTime(s.createdAt)}</td>
              <td className="px-5 py-3 tabular-nums">{s._count.findings}</td>
              <td className={cn("px-5 py-3 text-right font-semibold tabular-nums", scoreColor(s.score))}>{s.score ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

