import { createHmac, randomBytes } from "node:crypto";
import { PARTNER_SESSION_MAX_AGE_SECONDS } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { issuePartnerSessionToken, readPartnerSessionToken } from "./session-token";

const KEY_BYTES = 32;
const MS_PER_SECOND = 1_000;
const NOW_MS = Date.parse("2026-12-24T09:00:00Z");
const MAX_AGE_MS = PARTNER_SESSION_MAX_AGE_SECONDS * MS_PER_SECOND;
const KEY = new Uint8Array(randomBytes(KEY_BYTES));
const PARTNER = {
  id: "0193f0a0-0000-7000-8000-000000000001",
  slug: "cafe",
  nameAr: "مقهى",
  nameEn: "Cafe",
  sessionId: "0193f0a0-0000-7000-8000-0000000000aa",
};

/** توكن بحمولة يختارها الاختبار وتوقيع صحيح بالمفتاح: يختبر فحص الحمولة لا التوقيع. */
function signedWith(claims: Record<string, unknown>, context = "masar.partner-session.v1"): string {
  const payload = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
  const signature = createHmac("sha256", KEY).update(`${context}.${payload}`).digest("base64url");
  return `${payload}.${signature}`;
}

describe("توكن جلسة الشريك", () => {
  it("يُقرأ ما صدر بالمفتاح نفسه داخل عمره", () => {
    const token = issuePartnerSessionToken(PARTNER, KEY, NOW_MS);
    expect(readPartnerSessionToken(token, KEY, NOW_MS)).toEqual(PARTNER);
    expect(readPartnerSessionToken(token, KEY, NOW_MS + MAX_AGE_MS - MS_PER_SECOND)).toEqual(
      PARTNER,
    );
  });

  it("يُرفض عند انتهاء عمره ولو بقي الكوكي عند المتصفح", () => {
    const token = issuePartnerSessionToken(PARTNER, KEY, NOW_MS);
    expect(readPartnerSessionToken(token, KEY, NOW_MS + MAX_AGE_MS)).toBeNull();
    expect(readPartnerSessionToken(token, KEY, NOW_MS + MAX_AGE_MS * 2)).toBeNull();
  });

  it("يُرفض بمفتاح آخر، وبالنص الثابت الذي كان احتياطًا منشورًا", () => {
    const token = issuePartnerSessionToken(PARTNER, KEY, NOW_MS);
    const other = new Uint8Array(randomBytes(KEY_BYTES));
    expect(readPartnerSessionToken(token, other, NOW_MS)).toBeNull();
    const payload = Buffer.from(JSON.stringify(PARTNER), "utf8").toString("base64url");
    const legacy = createHmac("sha256", "masar-partner-portal-dev-key")
      .update(payload)
      .digest("base64url");
    expect(readPartnerSessionToken(`${payload}.${legacy}`, KEY, NOW_MS)).toBeNull();
  });

  it("يُرفض توكن عُبث بحمولته أو توقيعه أو شكله", () => {
    const token = issuePartnerSessionToken(PARTNER, KEY, NOW_MS);
    const [payload = "", signature = ""] = token.split(".");
    const forged = Buffer.from(
      JSON.stringify({ ...PARTNER, id: "another", iat: 0, exp: Number.MAX_SAFE_INTEGER }),
      "utf8",
    ).toString("base64url");
    expect(readPartnerSessionToken(`${forged}.${signature}`, KEY, NOW_MS)).toBeNull();
    expect(readPartnerSessionToken(`${payload}.${signature}x`, KEY, NOW_MS)).toBeNull();
    expect(readPartnerSessionToken(`${payload}.${signature}.extra`, KEY, NOW_MS)).toBeNull();
    expect(readPartnerSessionToken(payload, KEY, NOW_MS)).toBeNull();
    expect(readPartnerSessionToken("", KEY, NOW_MS)).toBeNull();
  });

  it("حمولة موقَّعة بلا وقت إصدار وانتهاء (الصيغة القديمة) مرفوضة", () => {
    expect(readPartnerSessionToken(signedWith({ ...PARTNER }), KEY, NOW_MS)).toBeNull();
  });

  it("حمولة موقَّعة سارية بلا معرّف جلسة (كوكي ما قبل جلسات القاعدة) مرفوضة", () => {
    const iat = NOW_MS / MS_PER_SECOND;
    const { sessionId, ...legacy } = PARTNER;
    const claims = { ...legacy, iat, exp: iat + PARTNER_SESSION_MAX_AGE_SECONDS };
    expect(readPartnerSessionToken(signedWith(claims), KEY, NOW_MS)).toBeNull();
    expect(readPartnerSessionToken(signedWith({ ...claims, sessionId }), KEY, NOW_MS)).toEqual(
      PARTNER,
    );
  });

  it("حمولة موقَّعة بعمر يتجاوز الحد أو بإصدار في المستقبل مرفوضة", () => {
    const nowSeconds = NOW_MS / MS_PER_SECOND;
    const tooLong = {
      ...PARTNER,
      iat: nowSeconds,
      exp: nowSeconds + PARTNER_SESSION_MAX_AGE_SECONDS * 2,
    };
    expect(readPartnerSessionToken(signedWith(tooLong), KEY, NOW_MS)).toBeNull();
    const future = nowSeconds + PARTNER_SESSION_MAX_AGE_SECONDS;
    const fromFuture = { ...PARTNER, iat: future, exp: future + PARTNER_SESSION_MAX_AGE_SECONDS };
    expect(readPartnerSessionToken(signedWith(fromFuture), KEY, NOW_MS)).toBeNull();
    const badTypes = { ...PARTNER, iat: String(nowSeconds), exp: "never" };
    expect(readPartnerSessionToken(signedWith(badTypes), KEY, NOW_MS)).toBeNull();
  });

  it("حمولة موقَّعة ناقصة الحقول أو ليست JSON مرفوضة", () => {
    const nowSeconds = NOW_MS / MS_PER_SECOND;
    const times = { iat: nowSeconds, exp: nowSeconds + PARTNER_SESSION_MAX_AGE_SECONDS };
    expect(
      readPartnerSessionToken(signedWith({ ...PARTNER, ...times, id: "" }), KEY, NOW_MS),
    ).toBeNull();
    expect(readPartnerSessionToken(signedWith({ ...times, slug: "cafe" }), KEY, NOW_MS)).toBeNull();
    const payload = Buffer.from("not json", "utf8").toString("base64url");
    const signature = createHmac("sha256", KEY)
      .update(`masar.partner-session.v1.${payload}`)
      .digest("base64url");
    expect(readPartnerSessionToken(`${payload}.${signature}`, KEY, NOW_MS)).toBeNull();
  });

  it("توقيع صحيح بلا سياق فصل المجال مرفوض", () => {
    const nowSeconds = NOW_MS / MS_PER_SECOND;
    const claims = {
      ...PARTNER,
      iat: nowSeconds,
      exp: nowSeconds + PARTNER_SESSION_MAX_AGE_SECONDS,
    };
    expect(readPartnerSessionToken(signedWith(claims), KEY, NOW_MS)).toEqual(PARTNER);
    expect(readPartnerSessionToken(signedWith(claims, "other.context"), KEY, NOW_MS)).toBeNull();
  });
});
