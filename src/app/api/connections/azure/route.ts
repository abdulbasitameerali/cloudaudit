import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireVerifiedUser } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { connectionSelect } from "@/lib/server/connections";
import { enforceLimit } from "@/lib/server/rate-limit";
import { azureKeySchema, listAzureSubscriptions } from "@/lib/azure/live-scan";
import { ScanAuthError } from "@/lib/scanners/types";

export const runtime = "nodejs";

/**
 * POST /api/connections/azure { tenantId, clientId, clientSecret } — saves a read-only service
 * principal after checking it can list at least one subscription. The secret is encrypted with
 * AES-256-GCM; only its last 4 characters are kept in clear for display.
 * Saving the same tenant + client again replaces the secret.
 */
export const POST = withErrors(async (req: Request) => {
  const { id: userId } = await requireVerifiedUser();
  await enforceLimit("scan-live:user", userId);
  const key = azureKeySchema.parse(await req.json().catch(() => ({})));

  let subs;
  try {
    subs = await listAzureSubscriptions(key);
  } catch (e) {
    if (e instanceof ScanAuthError) throw new ApiError(400, "CONNECTION_FAILED", e.message);
    throw e;
  }

  const label = `${subs.length === 1 ? subs[0].name : `${subs.length} subscriptions`} (app ${key.clientId.slice(0, 8)})`;
  const data = { encryptedPayload: encrypt(JSON.stringify(key)), label, keyHint: key.clientSecret.slice(-4) };
  const existing = await prisma.cloudCredential.findFirst({ where: { userId, provider: "azure", roleArn: `${key.tenantId}/${key.clientId}` }, select: { id: true } });
  const connection = existing
    ? await prisma.cloudCredential.update({ where: { id: existing.id }, data, select: connectionSelect })
    : await prisma.cloudCredential.create({
        // roleArn holds "tenant/client" (not secret) so the same principal is recognised when saved again.
        data: { userId, provider: "azure", type: "SERVICE_PRINCIPAL", region: "global", roleArn: `${key.tenantId}/${key.clientId}`, ...data },
        select: connectionSelect,
      });
  return NextResponse.json({ connection }, { status: existing ? 200 : 201 });
});
