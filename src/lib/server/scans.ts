import { prisma } from "./prisma";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

/** Tenant-scoped data access: every query filters by userId. */
export function listScans(userId: string) {
  return prisma.scan.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, createdAt: true, _count: { select: { findings: true } } },
  });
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
