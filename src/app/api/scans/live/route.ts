import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireUserId } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { encrypt } from "@/lib/server/crypto";
import { liveScanSchema } from "@/lib/validation";
import { AwsAuthError, scanAws } from "@/lib/aws/live-scan";
import { computeScore, runRules } from "@/lib/engine";

export const runtime = "nodejs";
export const maxDuration = 60;

/** POST /api/scans/live — JSON { accessKeyId, secretAccessKey, region }. Keys are stored only encrypted. */
export const POST = withErrors(async (req: Request) => {
  const userId = await requireUserId();
  const input = liveScanSchema.parse(await req.json().catch(() => ({})));
  const creds = { accessKeyId: input.accessKeyId, secretAccessKey: input.secretAccessKey };

  const credential = await prisma.cloudCredential.create({
    data: {
      userId,
      provider: "aws",
      region: input.region,
      keyHint: input.accessKeyId.slice(-4),
      encryptedPayload: encrypt(JSON.stringify(creds)),
    },
    select: { id: true },
  });
  const scan = await prisma.scan.create({
    data: { userId, mode: "LIVE", provider: "aws", status: "RUNNING", credentialId: credential.id, fileName: `AWS ${input.region} (…${input.accessKeyId.slice(-4)})` },
    select: { id: true },
  });

  try {
    const { resources, warnings } = await scanAws(creds, input.region);
    const findings = runRules(resources);
    const done = await prisma.scan.update({
      where: { id: scan.id },
      data: { status: "COMPLETED", score: computeScore(findings), resourceCount: resources.length, warnings, findings: { create: findings } },
      select: { id: true, provider: true, score: true, status: true, resourceCount: true, warnings: true, createdAt: true, _count: { select: { findings: true } } },
    });
    return NextResponse.json({ scan: done }, { status: 201 });
  } catch (e) {
    await prisma.scan.update({ where: { id: scan.id }, data: { status: "FAILED" } });
    if (e instanceof AwsAuthError) throw new ApiError(400, "AWS_AUTH_FAILED", e.message);
    throw e;
  }
});
