import { prisma } from "./prisma";
import { closeIfStale } from "../jobs/scan-jobs";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export type SeverityCounts = Record<keyof typeof SEVERITY_ORDER, number>;

export const PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/**
 * Tenant-scoped data access: every query filters by userId.
 * Cursor pagination, newest first: pass the previous page's nextCursor to get the next page.
 */
export async function listScans(userId: string, opts: { cursor?: string; limit?: number } = {}) {
  const take = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), MAX_PAGE_SIZE);
  const page = await prisma.scan.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1, // one extra row tells us whether there is another page
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    select: { id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, createdAt: true, _count: { select: { findings: true } } },
  });
  const hasMore = page.length > take;
  const scans = hasMore ? page.slice(0, take) : page;
  const nextCursor = hasMore ? scans[scans.length - 1].id : null;
  if (scans.length === 0) return { scans: [], nextCursor };

  // One grouped query for all listed scans (scan ids are already scoped to this user above).
  const groups = await prisma.finding.groupBy({
    by: ["scanId", "severity"],
    where: { scanId: { in: scans.map((s) => s.id) } },
    _count: { _all: true },
  });
  const counts = new Map<string, SeverityCounts>();
  for (const g of groups) {
    const c = counts.get(g.scanId) ?? { critical: 0, high: 0, medium: 0, low: 0 };
    c[g.severity] = g._count._all;
    counts.set(g.scanId, c);
  }
  return {
    scans: scans.map((s) => ({ ...s, severityCounts: counts.get(s.id) ?? { critical: 0, high: 0, medium: 0, low: 0 } })),
    nextCursor,
  };
}

export const countScans = (userId: string) => prisma.scan.count({ where: { userId } });

/** True when `cursor` is one of this user's scans (so a cursor can't probe other tenants' ids). */
export async function ownsScan(userId: string, id: string) {
  return (await prisma.scan.count({ where: { id, userId } })) === 1;
}

const scanSelect = {
  id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, warnings: true,
  regions: true, createdAt: true, completedAt: true,
  findings: { select: { id: true, ruleId: true, title: true, severity: true, resourceId: true, provider: true, description: true, remediation: true } },
  parts: { select: { status: true } },
} as const;

export async function getScan(userId: string, id: string) {
  let scan = await prisma.scan.findFirst({ where: { id, userId }, select: scanSelect });
  // A live scan whose jobs never reported back is closed here, the first time someone looks at it.
  if (scan?.status === "RUNNING" && (await closeIfStale(scan.id, scan.createdAt))) {
    scan = await prisma.scan.findFirst({ where: { id, userId }, select: scanSelect });
  }
  if (!scan) return null;

  scan.findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId));
  const { parts, ...rest } = scan;
  return {
    ...rest,
    progress: parts.length ? { total: parts.length, finished: parts.filter((p) => p.status !== "PENDING").length } : null,
  };
}
