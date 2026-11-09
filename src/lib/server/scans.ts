import { prisma } from "./prisma";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export type SeverityCounts = Record<keyof typeof SEVERITY_ORDER, number>;

/** Tenant-scoped data access: every query filters by userId. */
export async function listScans(userId: string) {
  const scans = await prisma.scan.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, createdAt: true, _count: { select: { findings: true } } },
  });
  if (scans.length === 0) return [];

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
  return scans.map((s) => ({ ...s, severityCounts: counts.get(s.id) ?? { critical: 0, high: 0, medium: 0, low: 0 } }));
}

export async function getScan(userId: string, id: string) {
  const scan = await prisma.scan.findFirst({
    where: { id, userId },
    select: {
      id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, warnings: true, createdAt: true,
      findings: { select: { id: true, ruleId: true, title: true, severity: true, resourceId: true, provider: true, description: true, remediation: true } },
    },
  });
  scan?.findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.ruleId.localeCompare(b.ruleId));
  return scan;
}
