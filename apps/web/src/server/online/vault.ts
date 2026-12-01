import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = IV_BYTES + TAG_BYTES;

export function randomToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function digestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function encryptionKey(): Buffer {
  const value = process.env.ONLINE_DATA_KEY ?? "";
  if (!/^[a-f0-9]{64}$/iu.test(value)) throw new Error("ONLINE_DATA_KEY must be 32 bytes in hex");
  return Buffer.from(value, "hex");
}

export function protect(value: unknown, purpose: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function reveal(value: string, purpose: string): unknown {
  const data = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", encryptionKey(), data.subarray(0, IV_BYTES));
  cipher.setAAD(Buffer.from(purpose));
  cipher.setAuthTag(data.subarray(IV_BYTES, HEADER_BYTES));
  return JSON.parse(
    Buffer.concat([cipher.update(data.subarray(HEADER_BYTES)), cipher.final()]).toString("utf8"),
  );
}
