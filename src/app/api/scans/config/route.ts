import { NextResponse } from "next/server";
import { prisma } from "@/lib/server/prisma";
import { requireUserId } from "@/lib/server/auth";
import { ApiError, withErrors } from "@/lib/server/errors";
import { configUploadSchema } from "@/lib/validation";
import { ConfigParseError, scanConfig } from "@/lib/engine/parse";
import { enforceLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/** POST /api/scans/config — multipart/form-data with field "file" (.tf or .json, max 2MB). */
export const POST = withErrors(async (req: Request) => {
  const userId = await requireUserId();
  await enforceLimit("scan-config:user", userId);
  const form = await req.formData().catch(() => {
    throw new ApiError(400, "BAD_REQUEST", "Expected multipart/form-data");
  });
  const { file } = configUploadSchema.parse({ file: form.get("file") });

  let result;
  try {
    result = await scanConfig(file.name, await file.text());
  } catch (e) {
    if (e instanceof ConfigParseError) throw new ApiError(422, "UNPARSEABLE_CONFIG", e.message);
    throw e;
  }

  const scan = await prisma.scan.create({
    data: {
      userId,
      mode: "CONFIG",
      provider: result.provider,
      status: "COMPLETED",
      score: result.score,
      fileName: file.name.slice(0, 255),
      resourceCount: result.resourceCount,
      findings: { create: result.findings },
    },
    select: { id: true, provider: true, score: true, status: true, resourceCount: true, createdAt: true, _count: { select: { findings: true } } },
  });

  return NextResponse.json({ scan }, { status: 201 });
});
