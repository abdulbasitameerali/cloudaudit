import { FileSearch, PlusCircle } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { countScans, listScans, ownsScan } from "@/lib/server/scans";
import { RecentScansTable } from "@/components/Dashboard";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";

export const dynamic = "force-dynamic";

export default async function ScanHistory({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const { cursor } = await searchParams;
  const safeCursor = cursor && cursor.length <= 64 && (await ownsScan(userId, cursor)) ? cursor : undefined;
  const [{ scans, nextCursor }, total] = await Promise.all([listScans(userId, { cursor: safeCursor }), countScans(userId)]);
  const rows = scans.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() }));

  return (
    <div className="space-y-6">
      <PageHeader title="Scan history" description={`${total} scan${total === 1 ? "" : "s"}, newest first.`}
        action={<Button asChild><Link href="/scans/new"><PlusCircle /> New scan</Link></Button>} />
      {scans.length === 0 ? (
        <EmptyState icon={FileSearch} title="No scans yet" description="Upload a config file or connect a read-only AWS account to run your first scan."
          action={<Button asChild><Link href="/scans/new">Run a scan</Link></Button>} />
      ) : (
        <Card className="overflow-hidden"><RecentScansTable scans={rows} /></Card>
      )}
      {(safeCursor || nextCursor) && (
        <div className="flex justify-between">
          {safeCursor ? <Button asChild variant="outline" size="sm"><Link href="/scans">Newest scans</Link></Button> : <span />}
          {nextCursor && <Button asChild variant="outline" size="sm"><Link href={`/scans?cursor=${nextCursor}`}>Older scans</Link></Button>}
        </div>
      )}
    </div>
  );
}
