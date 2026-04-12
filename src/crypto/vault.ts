/**
 * VAULT CRYPTO
 * Atom: encrypt/decrypt real API keys stored in SQLite.
 * Uses Node.js built-in crypto — no external dependency.
 * Algorithm: AES-256-GCM (authenticated encryption — detects tampering)
 *
 * Key derivation: PBKDF2(secret, agentId, 100k rounds) → 32 bytes
 * This means the same ciphertext is unreadable without the agent's ID.
 */
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;   // GCM standard
const TAG_LENGTH = 16;  // GCM auth tag

function deriveKey(agentId: string): Buffer {
  const secret = process.env.VAULT_ENCRYPTION_SECRET!;
  return pbkdf2Sync(secret, agentId, 100_000, 32, "sha256");
}

/** Encrypt a real API key before storing in SQLite vault */
export function encrypt(plaintext: string, agentId: string): string {
  const key = deriveKey(agentId);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Store as: iv(12) + tag(16) + ciphertext → base64
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

/** Decrypt a real API key from SQLite vault */
export function decrypt(ciphertext: string, agentId: string): string {
  const key = deriveKey(agentId);
  const buf = Buffer.from(ciphertext, "base64");
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = buf.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted) + decipher.final("utf8");
}
