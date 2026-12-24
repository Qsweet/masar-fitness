import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = IV_BYTES + TAG_BYTES;
const SEALED_TEXT_PREFIX = "enc:v1:";

export function randomToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function digestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const HEX_KEY_RE = /^[a-f0-9]{64}$/iu;

/**
 * يدعم تدوير المفاتيح بدون انقطاع عبر `ONLINE_DATA_KEYS` (مفاتيح مفصولة بفاصلة: الأول نشط والبقية لفك التشفير)
 * مع التوافق الكامل مع `ONLINE_DATA_KEY` المفرد.
 */
function encryptionKeyRing(): readonly Buffer[] {
  const rawList = process.env.ONLINE_DATA_KEYS?.trim();
  const candidates = rawList
    ? rawList
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    : [process.env.ONLINE_DATA_KEY ?? ""];
  const valid = candidates.filter((k) => HEX_KEY_RE.test(k)).map((k) => Buffer.from(k, "hex"));
  if (valid.length === 0) throw new Error("ONLINE_DATA_KEY must be 32 bytes in hex");
  return valid;
}

/** هل مفتاح بيانات يلا ستارت مضبوط وصالح؟ يُسأل قبل فتح البيع؛ لا يخرج منه شيء عن المفتاح. */
export function hasEncryptionKey(): boolean {
  try {
    return encryptionKeyRing().length > 0;
  } catch {
    return false;
  }
}

function activeEncryptionKey(): Buffer {
  const first = encryptionKeyRing()[0];
  if (!first) throw new Error("ONLINE_DATA_KEY must be 32 bytes in hex");
  return first;
}

export function protect(value: unknown, purpose: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", activeEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(purpose));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function decryptWithKey(data: Buffer, key: Buffer, purpose: string): unknown {
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, IV_BYTES));
  cipher.setAAD(Buffer.from(purpose));
  cipher.setAuthTag(data.subarray(IV_BYTES, HEADER_BYTES));
  return JSON.parse(
    Buffer.concat([cipher.update(data.subarray(HEADER_BYTES)), cipher.final()]).toString("utf8"),
  );
}

export function reveal(value: string, purpose: string): unknown {
  const data = Buffer.from(value, "base64url");
  if (data.length <= HEADER_BYTES) {
    throw new Error("Malformed encrypted payload");
  }
  let lastErr: unknown;
  for (const key of encryptionKeyRing()) {
    try {
      return decryptWithKey(data, key, purpose);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Decryption failed");
}

/** غرض تشفير تذاكر الدعم الصحي للمشترك بـ AES-256-GCM. */
export function supportCasePurpose(orderId: string): string {
  return `digital_support_case:${orderId}`;
}

/** يشفّر نصًا حساسًا ببادئة إصدار (`enc:v1:`) لضمان التوافق الخلفي وإمكانية تدوير المفاتيح. */
export function sealText(plain: string, purpose: string): string {
  return `${SEALED_TEXT_PREFIX}${protect(plain, purpose)}`;
}

/** يفك تشفير النص إذا كان مشفّرًا ببادئة `enc:v1:` أو يعيد النص القديم كما هو بتوافق خلفي آمن. */
export function revealText(stored: string, purpose: string): string {
  if (!stored.startsWith(SEALED_TEXT_PREFIX)) return stored;
  try {
    const decoded = reveal(stored.slice(SEALED_TEXT_PREFIX.length), purpose);
    return typeof decoded === "string" ? decoded : "";
  } catch {
    process.stderr.write(
      `${JSON.stringify({
        level: "warn",
        event: "online.vault_decrypt_failed",
        purposePrefix: purpose.split(":")[0] ?? "unknown",
        time: new Date().toISOString(),
      })}\n`,
    );
    return "";
  }
}
