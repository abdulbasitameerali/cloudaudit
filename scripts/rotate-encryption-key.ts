// Re-encrypts every saved secret with the current ENCRYPTION_KEY / ENCRYPTION_KEY_ID.
// Run after moving the previous key into ENCRYPTION_KEYS_OLD:  npm run rotate-keys
// Safe to run more than once: values already on the current key are skipped.
import { PrismaClient } from "@prisma/client";
import { decrypt, encrypt, needsReencrypt } from "../src/lib/server/crypto.ts";

const prisma = new PrismaClient();
let rotated = 0;
let skipped = 0;
let failed = 0;

const rows = await prisma.cloudCredential.findMany({
  where: { encryptedPayload: { not: null } },
  select: { id: true, encryptedPayload: true },
});

for (const row of rows) {
  const payload = row.encryptedPayload!;
  if (!needsReencrypt(payload)) {
    skipped++;
    continue;
  }
  try {
    const next = encrypt(decrypt(payload));
    // Only update if nobody changed the row meanwhile.
    const { count } = await prisma.cloudCredential.updateMany({ where: { id: row.id, encryptedPayload: payload }, data: { encryptedPayload: next } });
    if (count === 1) rotated++;
    else skipped++;
  } catch (e) {
    failed++;
    console.error(`Could not rotate credential ${row.id}: ${(e as Error).message}`);
  }
}

await prisma.$disconnect();
console.log(`Re-encrypted ${rotated}, already current ${skipped}, failed ${failed} (of ${rows.length}).`);
if (failed > 0) process.exit(1);
