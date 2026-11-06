import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { getScan } from "@/lib/server/scans";
import { SeverityBadge, scoreColor, type SeverityName } from "@/components/SeverityBadge";

export const dynamic = "force-dynamic";

export default async function ScanResult({ params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const scan = await getScan(userId, (await params).id);
  if (!scan) notFound();

  const counts: Record<SeverityName, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of scan.findings) counts[f.severity]++;

  return (
    <div className="space-y-6">
      <Link href="/scans" className="text-sm text-indigo-600 hover:underline">&larr; Back to history</Link>
      <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
        <div className="rounded-lg border bg-white p-6 text-center">
          <div className="text-sm text-slate-500">Security score</div>
          <div className={`text-5xl font-bold ${scoreColor(scan.score)}`}>{scan.score ?? "—"}</div>
          <div className="text-xs text-slate-400">out of 100</div>
        </div>
        <div className="rounded-lg border bg-white p-6 text-sm">
          <h1 className="mb-2 text-xl font-semibold">{scan.fileName ?? "Scan"}</h1>
          <p className="text-slate-600">
            {scan.provider.toUpperCase()} · {scan.mode} · {scan.resourceCount} resources checked · {scan.createdAt.toLocaleString()}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {(Object.keys(counts) as SeverityName[]).map((s) => (
              <span key={s} className="flex items-center gap-1">
                <SeverityBadge severity={s} /> {counts[s]}
              </span>
            ))}
          </div>
        </div>
      </div>

      {scan.status === "FAILED" && (
        <p role="alert" className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800">This scan failed. Check the keys and try again.</p>
      )}
      {scan.warnings.length > 0 && (
        <ul className="rounded border border-yellow-200 bg-yellow-50 p-4 text-sm text-yellow-900">
          {scan.warnings.map((w) => <li key={w}>Warning: {w}</li>)}
        </ul>
      )}

      {scan.findings.length === 0 ? (
        <p className="rounded border bg-white p-8 text-center text-green-700">No misconfigurations found.</p>
      ) : (
        <div className="overflow-x-auto rounded border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="p-3">Severity</th>
                <th className="p-3">Rule</th>
                <th className="p-3">Resource</th>
                <th className="p-3">Details and remediation</th>
              </tr>
            </thead>
            <tbody>
              {scan.findings.map((f) => (
                <tr key={f.id} className="border-t align-top">
                  <td className="p-3"><SeverityBadge severity={f.severity} /></td>
                  <td className="p-3">
                    <div className="font-medium">{f.title}</div>
                    <div className="text-xs text-slate-500">{f.ruleId}</div>
                  </td>
                  <td className="p-3 font-mono text-xs break-all">{f.resourceId}</td>
                  <td className="p-3">
                    <p>{f.description}</p>
                    <p className="mt-2 rounded bg-green-50 p-2 text-green-900">
                      <span className="font-semibold">Fix: </span>{f.remediation}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
