import { FileSearch, PlusCircle } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { listScans } from "@/lib/server/scans";
import { RecentScansTable } from "@/components/Dashboard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";

export const dynamic = "force-dynamic";

export default async function ScanHistory() {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const scans = await listScans(userId);
  const rows = scans.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() }));

  return (
    <div className="space-y-6">
      <PageHeader title="Scan history" description={`${scans.length} scan${scans.length === 1 ? "" : "s"}, newest first.`}
        action={<Button asChild><Link href="/scans/new"><PlusCircle /> New scan</Link></Button>} />
      {scans.length === 0 ? (
        <EmptyState icon={FileSearch} title="No scans yet" description="Upload a config file or connect a read-only AWS account to run your first scan."
          action={<Button asChild><Link href="/scans/new">Run a scan</Link></Button>} />
      ) : (
        <Card className="overflow-hidden"><RecentScansTable scans={rows} /></Card>
      )}
    </div>
  );
}
