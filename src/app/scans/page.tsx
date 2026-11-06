import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { listScans } from "@/lib/server/scans";
import { scoreColor } from "@/components/SeverityBadge";

export const dynamic = "force-dynamic";

export default async function ScanHistory() {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const scans = await listScans(userId);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Scan history</h1>
        <Link href="/scans/new" className="rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white">New scan</Link>
      </div>
      {scans.length === 0 ? (
        <p className="rounded border bg-white p-8 text-center text-slate-600">
          No scans yet. Upload a config file to run your first scan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100 text-slate-600">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">File</th>
                <th className="p-3">Provider</th>
                <th className="p-3">Mode</th>
                <th className="p-3">Findings</th>
                <th className="p-3">Score</th>
              </tr>
            </thead>
            <tbody>
              {scans.map((s) => (
                <tr key={s.id} className="border-t hover:bg-slate-50">
                  <td className="p-3">
                    <Link href={`/scans/${s.id}`} className="text-indigo-600 hover:underline">{s.createdAt.toLocaleString()}</Link>
                  </td>
                  <td className="p-3">{s.fileName ?? "—"}</td>
                  <td className="p-3 uppercase">{s.provider}</td>
                  <td className="p-3">{s.mode}</td>
                  <td className="p-3">{s._count.findings}</td>
                  <td className={`p-3 font-semibold ${scoreColor(s.score)}`}>{s.score ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
