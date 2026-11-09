import { NextResponse } from "next/server";
import { requireVerifiedUser } from "@/lib/server/auth";
import { withErrors } from "@/lib/server/errors";
import { getOrCreateExternalId } from "@/lib/server/connections";
import { cloudAuditAccountId } from "@/lib/aws/assume-role";

/**
 * GET /api/connections/aws/setup — what the user needs to create the read-only role:
 * CloudAudit's AWS account id, their External ID and the CloudFormation template.
 */
export const GET = withErrors(async (req: Request) => {
  const { id: userId } = await requireVerifiedUser();
  const accountId = cloudAuditAccountId();
  if (!accountId) return NextResponse.json({ enabled: false });

  const externalId = await getOrCreateExternalId(userId);
  const templateUrl = new URL("/cloudaudit-role.yaml", req.url).toString();

  // AWS's quick-create link only accepts a template hosted on S3, so it's offered only when one is configured.
  const s3Template = process.env.CLOUDAUDIT_TEMPLATE_S3_URL;
  const quickCreateUrl = s3Template
    ? `https://console.aws.amazon.com/cloudformation/home#/stacks/quickcreate?${new URLSearchParams({
        templateURL: s3Template,
        stackName: "CloudAuditReadOnly",
        param_CloudAuditAccountId: accountId,
        param_ExternalId: externalId,
      })}`
    : null;

  return NextResponse.json({ enabled: true, accountId, externalId, templateUrl, quickCreateUrl });
});
