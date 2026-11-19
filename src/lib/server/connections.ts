import { randomBytes } from "node:crypto";
import { prisma } from "./prisma";

/** Public view of a saved connection. Never includes ciphertext. */
export const connectionSelect = {
  id: true, provider: true, type: true, roleArn: true, keyHint: true, region: true, label: true, hostKeyFingerprint: true, createdAt: true,
  _count: { select: { scans: true } },
} as const;

/** Tenant-scoped: only this user's connections. */
export function listConnections(userId: string) {
  return prisma.cloudCredential.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: connectionSelect });
}

/**
 * Deletes a connection (and, for key connections, the encrypted keys). Past scans are kept;
 * their credentialId is set to null by the schema's onDelete: SetNull.
 * Returns false when the id doesn't exist or belongs to someone else.
 */
export async function deleteConnection(userId: string, id: string): Promise<boolean> {
  const { count } = await prisma.cloudCredential.deleteMany({ where: { id, userId } });
  return count === 1;
}

/** Returns the user's External ID, creating one on first use. 32 random bytes, hex. */
export async function getOrCreateExternalId(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { awsExternalId: true } });
  if (user?.awsExternalId) return user.awsExternalId;
  const externalId = randomBytes(32).toString("hex");
  // Only set it if still empty, so two parallel first requests can't hand out different ids.
  await prisma.user.updateMany({ where: { id: userId, awsExternalId: null }, data: { awsExternalId: externalId } });
  const fresh = await prisma.user.findUnique({ where: { id: userId }, select: { awsExternalId: true } });
  return fresh!.awsExternalId!;
}
