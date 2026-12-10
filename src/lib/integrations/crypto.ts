import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Criptografia de credenciais de integrações (AES-256-GCM).
 * A chave fica só no servidor (INTEGRATIONS_ENCRYPTION_KEY, 32 bytes em base64);
 * no banco ficam apenas texto cifrado, IV e tag de autenticação.
 */
export type Sealed = { ciphertext: string; iv: string; auth_tag: string };

function key(): Buffer {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY ?? "";
  const buf = Buffer.from(raw, "base64");
  if (buf.length !== 32) {
    throw new Error("INTEGRATIONS_ENCRYPTION_KEY ausente ou inválida (32 bytes em base64).");
  }
  return buf;
}

export const hasEncryptionKey = () => {
  try {
    key();
    return true;
  } catch {
    return false;
  }
};

export function seal(plain: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), auth_tag: cipher.getAuthTag().toString("base64") };
}

export function open(s: Sealed): string {
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(s.iv, "base64"));
  decipher.setAuthTag(Buffer.from(s.auth_tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(s.ciphertext, "base64")), decipher.final()]).toString("utf8");
}

/** Comparação em tempo constante (tokens de webhook). */
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
