// AES-256-GCM encryption/decryption for tenant database connection strings stored in the Master DB.
// Server-only. Requires TENANT_ENCRYPTION_KEY in the environment.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGO = "aes-256-gcm";

function keyBytes(): Buffer {
  const raw = process.env.TENANT_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new Error("TENANT_ENCRYPTION_KEY is not set — add your encryption/decryption key to .env.local or Vercel");
  }
  // Derive a fixed 32-byte key from any passphrase or hex/base64 secret
  return createHash("sha256").update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const key = keyBytes();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted tenant connection string");
  const [ivB64, tagB64, dataB64] = parts;
  const key = keyBytes();
  const decipher = createDecipheriv(ALGO, key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]);
  return decrypted.toString("utf8");
}
