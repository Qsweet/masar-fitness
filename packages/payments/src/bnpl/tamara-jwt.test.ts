import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTamaraNotificationJwt } from "./verify";

/** نُقلت من verify.test.ts مع الدالة، وأضيفت صفوف `exp`. */
const NOTIFICATION_TOKEN = "tamara-notification-fixture";

describe("verifyTamaraNotificationJwt", () => {
  const SECRET = NOTIFICATION_TOKEN;
  const NOW = new Date("2026-12-22T10:00:00Z");
  const NOW_SECONDS = NOW.getTime() / 1000;
  function encode(value: unknown): string {
    return Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString(
      "base64url",
    );
  }
  function sign(header: string, payload: string, secret = SECRET): string {
    const sig = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
    return `${header}.${payload}.${sig}`;
  }
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ order_id: "tamara-order-1" });
  function claims(value: unknown): string {
    return sign(header, encode(value));
  }

  it("توقيع صحيح بالسر نفسه مقبول (بلا exp: الوثيقة لا تنص أنه موجود دائمًا)", () => {
    expect(verifyTamaraNotificationJwt(sign(header, payload), SECRET)).toBe(true);
  });

  it("سر آخر، أو حمولة معدَّلة، أو توقيع مبتور: مرفوض", () => {
    const token = sign(header, payload);
    expect(verifyTamaraNotificationJwt(sign(header, payload, "other-secret"), SECRET)).toBe(false);
    const tampered = encode({ order_id: "other" });
    const [, , sig] = token.split(".");
    expect(verifyTamaraNotificationJwt(`${header}.${tampered}.${sig ?? ""}`, SECRET)).toBe(false);
    expect(verifyTamaraNotificationJwt(token.slice(0, -1), SECRET)).toBe(false);
  });

  it.each(["", "a.b", "a.b.c.d", ".b.c", "a..c", "a.b."])("شكل غير صالح مرفوض: «%s»", (token) => {
    expect(verifyTamaraNotificationJwt(token, SECRET)).toBe(false);
  });

  it("exp في المستقبل، أو مضى ضمن سماحية 60 ثانية: مقبول", () => {
    const official = { exp: NOW_SECONDS + 900, iat: NOW_SECONDS, iss: "Tamara" };
    expect(verifyTamaraNotificationJwt(claims(official), SECRET, NOW)).toBe(true);
    expect(verifyTamaraNotificationJwt(claims({ exp: NOW_SECONDS - 60 }), SECRET, NOW)).toBe(true);
  });

  it.each([
    ["مضى بأكثر من السماحية", { exp: NOW_SECONDS - 61 }],
    ["قديم جدًّا (مثال الوثيقة 2023)", { exp: 1_681_216_443, iat: 1_681_215_543, iss: "Tamara" }],
    ["exp نص", { exp: String(NOW_SECONDS + 900) }],
    ["exp null", { exp: null }],
    ["حمولة مصفوفة", [1]],
    ["حمولة ليست JSON", "not-json"],
  ])("موقَّع صحيحًا لكن %s: مرفوض", (_label, value) => {
    expect(verifyTamaraNotificationJwt(claims(value), SECRET, NOW)).toBe(false);
  });

  it("exp مزوَّر في حمولة بلا توقيع صحيح لا يُنقذ الرمز", () => {
    const forged = sign(header, encode({ exp: NOW_SECONDS + 900 }), "attacker-secret");
    expect(verifyTamaraNotificationJwt(forged, SECRET, NOW)).toBe(false);
  });
});
