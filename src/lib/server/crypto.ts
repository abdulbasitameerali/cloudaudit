import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM encryption for secrets at rest (e.g. saved AWS access keys), with key rotation.
 *
 * Env:
 * - ENCRYPTION_KEY       current key, 64 hex chars (32 bytes). Used for all new encryptions.
 * - ENCRYPTION_KEY_ID    short id of the current key (default "k1"). Change it whenever the key changes.
 * - ENCRYPTION_KEYS_OLD  optional, retired keys still needed to decrypt: "k1:<hex>,k2:<hex>"
 *
 * Format: "v2:<keyId>:<iv b64>:<auth tag b64>:<ciphertext b64>" (fresh 12-byte IV per call).
 * Legacy "v1:<iv>:<tag>:<ct>" values (no key id) are still readable; every known key is tried and the
 * GCM auth tag tells which one is right. Rotate: set the new key + id, move the old one to
 * ENCRYPTION_KEYS_OLD, run `npm run rotate-keys`, then remove the old key.
 */
const HEX_KEY = /^[0-9a-fA-F]{64}$/;
const KEY_ID = /^[A-Za-z0-9_-]{1,16}$/;

interface Keyring { currentId: string; keys: Map<string, Buffer> }

function keyring(): Keyring {
  const current = process.env.ENCRYPTION_KEY ?? "";
  const currentId = process.env.ENCRYPTION_KEY_ID || "k1";
  if (!HEX_KEY.test(current)) throw new Error("ENCRYPTION_KEY must be 64 hex characters (32 bytes)");
  if (!KEY_ID.test(currentId)) throw new Error("ENCRYPTION_KEY_ID must be 1-16 letters, digits, _ or -");

  const keys = new Map<string, Buffer>([[currentId, Buffer.from(current, "hex")]]);
  for (const entry of (process.env.ENCRYPTION_KEYS_OLD ?? "").split(",").map((s) => s.trim()).filter(Boolean)) {
    const [id, hex] = entry.split(":");
    if (!KEY_ID.test(id ?? "") || !HEX_KEY.test(hex ?? "")) throw new Error("ENCRYPTION_KEYS_OLD must look like k1:<64 hex>,k2:<64 hex>");
    if (id === currentId) throw new Error("ENCRYPTION_KEYS_OLD must not reuse the current ENCRYPTION_KEY_ID");
    keys.set(id, Buffer.from(hex, "hex"));
  }
  return { currentId, keys };
}

export function encrypt(plaintext: string): string {
  const { currentId, keys } = keyring();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keys.get(currentId)!, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v2", currentId, iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

function open(key: Buffer, iv: string, tag: string, ct: string): string {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

export function decrypt(payload: string): string {
  const { keys } = keyring();
  const parts = payload.split(":");

  if (parts[0] === "v2" && parts.length === 5) {
    const [, kid, iv, tag, ct] = parts;
    const key = keys.get(kid);
    if (!key) throw new Error(`Unknown encryption key id "${kid}" (add it to ENCRYPTION_KEYS_OLD)`);
    return open(key, iv, tag, ct);
  }

  if (parts[0] === "v1" && parts.length === 4) {
    const [, iv, tag, ct] = parts;
    for (const key of keys.values()) {
      try {
        return open(key, iv, tag, ct);
      } catch {
        // wrong key: the GCM tag check failed, try the next one
      }
    }
    throw new Error("No configured key can decrypt this value");
  }

  throw new Error("Unsupported ciphertext format");
}

/** True when the value isn't encrypted with the current key (legacy v1 or an older key id). */
export function needsReencrypt(payload: string): boolean {
  const [version, kid] = payload.split(":");
  return version !== "v2" || kid !== keyring().currentId;
}
