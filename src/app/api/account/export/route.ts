import { prisma } from "@/lib/server/prisma";
import { requireUser } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";

/**
 * GET /api/account/export — everything CloudAudit holds about the user, as a JSON download.
 * Secrets are never included: no password hash, no encrypted keys, no ExternalId.
 */
export const GET = withErrors(async () => {
  const { id } = await requireUser();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id },
    select: {
      email: true,
      createdAt: true,
      emailVerifiedAt: true,
      credentials: { select: { id: true, provider: true, type: true, roleArn: true, keyHint: true, region: true, createdAt: true } },
      scans: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true, mode: true, provider: true, status: true, score: true, fileName: true, resourceCount: true, warnings: true, createdAt: true,
          findings: { select: { ruleId: true, title: true, severity: true, resourceId: true, provider: true, description: true, remediation: true } },
        },
      },
    },
  });

  const body = JSON.stringify({ exportedAt: new Date().toISOString(), format: "cloudaudit-export-v1", account: user }, null, 2);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cloudaudit-export-${date}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
