import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AuthenticatedPartner } from "@masar/db";
import { PARTNER_SESSION_MAX_AGE_SECONDS } from "@masar/domain";

/** تسامح مع فرق ساعة بسيط بين الخوادم عند فحص وقت الإصدار. */
const CLOCK_SKEW_SECONDS = 60;
const MS_PER_SECOND = 1_000;
/** فصل المجال: المفتاح نفسه يشفّر أسرار اللوحة، فتوقيع جلسة الشريك لا يصلح لأي غرض آخر. */
const SIGNING_CONTEXT = "masar.partner-session.v1";

/** شريك بجلسة: `sessionId` صف `partner_sessions` الذي يُفحص مع كل قراءة ويُلغى عند الخروج وتغيير الرمز. */
export interface PartnerSession extends AuthenticatedPartner {
  readonly sessionId: string;
}

interface SessionClaims extends PartnerSession {
  /** وقت الإصدار والانتهاء بالثواني منذ الحقبة. */
  readonly iat: number;
  readonly exp: number;
}

function sign(payloadB64: string, key: Uint8Array): Buffer {
  return createHmac("sha256", key).update(`${SIGNING_CONTEXT}.${payloadB64}`).digest();
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function parseClaims(rawJson: string): SessionClaims | null {
  let parsed: Partial<Record<keyof SessionClaims, unknown>>;
  try {
    parsed = JSON.parse(rawJson) as Partial<Record<keyof SessionClaims, unknown>>;
  } catch {
    return null;
  }
  const { id, slug, nameAr, nameEn, sessionId, iat, exp } = parsed;
  if (!isText(id) || !isText(slug) || !isText(nameAr) || !isText(nameEn)) {
    return null;
  }
  // كوكي صدر قبل جلسات القاعدة لا يمكن إلغاؤه، فلا يُقبل
  if (!isText(sessionId)) {
    return null;
  }
  if (!isWholeNumber(iat) || !isWholeNumber(exp)) {
    return null;
  }
  return { id, slug, nameAr, nameEn, sessionId, iat, exp };
}

/** هل الجلسة ضمن عمرها؟ ترفض المنتهية، والصادرة في المستقبل، وما يتجاوز عمره المعلن الحد. */
function isLive(claims: SessionClaims, nowSeconds: number): boolean {
  return (
    claims.exp > nowSeconds &&
    claims.iat <= nowSeconds + CLOCK_SKEW_SECONDS &&
    claims.exp - claims.iat <= PARTNER_SESSION_MAX_AGE_SECONDS
  );
}

/** يصدر توكن جلسة موقَّعًا (`HMAC-SHA256`) يحمل وقت الإصدار والانتهاء داخل الحمولة. */
export function issuePartnerSessionToken(
  partner: PartnerSession,
  key: Uint8Array,
  nowMs: number,
): string {
  const iat = Math.floor(nowMs / MS_PER_SECOND);
  const claims: SessionClaims = {
    id: partner.id,
    slug: partner.slug,
    nameAr: partner.nameAr,
    nameEn: partner.nameEn,
    sessionId: partner.sessionId,
    iat,
    exp: iat + PARTNER_SESSION_MAX_AGE_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  return `${payloadB64}.${sign(payloadB64, key).toString("base64url")}`;
}

/**
 * يتحقق من التوقيع بمقارنة ثابتة الزمن ثم من العمر على الخادم. يرجع `null` لأي توكن مزوَّر أو
 * منتهٍ أو بلا حقلَي الوقت أو معرّف الجلسة (ومنها كل جلسة صدرت قبل إضافتها).
 */
export function readPartnerSessionToken(
  token: string,
  key: Uint8Array,
  nowMs: number,
): PartnerSession | null {
  const parts = token.split(".");
  const [payloadB64 = "", signatureB64 = ""] = parts;
  if (parts.length !== 2 || payloadB64 === "" || signatureB64 === "") {
    return null;
  }
  const given = Buffer.from(signatureB64, "base64url");
  const expected = sign(payloadB64, key);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return null;
  }
  const claims = parseClaims(Buffer.from(payloadB64, "base64url").toString("utf8"));
  if (claims === null || !isLive(claims, Math.floor(nowMs / MS_PER_SECOND))) {
    return null;
  }
  const { id, slug, nameAr, nameEn, sessionId } = claims;
  return { id, slug, nameAr, nameEn, sessionId };
}
