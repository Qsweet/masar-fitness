import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RateLimitKey } from "@masar/db";
import {
  LINK_SEND_LIMITS,
  OTP_SEND_LIMITS,
  OTP_VERIFY_LIMITS,
  PARTNER_PIN_LIMITS,
  type AuthLimitRule,
} from "@/config/auth-limits";

/** قرارات المحدِّد حول القاعدة: الإغلاق عند الفشل، والبصمة بمفتاح. العدّ الحقيقي في اختبار التكامل. */
const PHONE = "+966500000123";
const KEY_BYTES = 32;
const NOW = new Date("2026-12-26T09:00:00Z");
const RULE: AuthLimitRule = { scope: "test.a", limit: 2, windowMs: 1_000 };
const OTHER: AuthLimitRule = { ...RULE, scope: "test.b" };

const state = vi.hoisted(() => ({ key: null as Uint8Array | null, preview: false }));
vi.mock("../env", () => ({ getEnv: () => ({ ADMIN_SECRET_KEY: state.key }) }));
vi.mock("../preview-mode", () => ({ previewShortcutsAllowed: () => state.preview }));
vi.mock("../db", () => ({ getDb: () => ({}) }));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ logger }));
type Consume = (
  db: unknown,
  key: RateLimitKey,
) => Promise<{ hits: number; windowEndsAt: Date } | null>;
const consumeRateLimit = vi.fn<Consume>();
const purgeExpiredRateLimits = vi.fn(() => Promise.resolve(0));
const releaseRateLimit = vi.fn(() => Promise.resolve());
vi.mock("@masar/db", () => ({ consumeRateLimit, purgeExpiredRateLimits, releaseRateLimit }));

const { consumeLimits, limitRefusal, rateLimitKey, releaseLimits } = await import("./shared");
const STEPS = [
  { rule: RULE, subject: PHONE },
  { rule: OTHER, subject: PHONE },
];

beforeEach(() => {
  vi.clearAllMocks();
  Reflect.deleteProperty(globalThis, "masarRateLimitPreviewKey");
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.preview = false;
  consumeRateLimit.mockResolvedValue({ hits: 2, windowEndsAt: NOW });
});

describe("المحدِّد المشترك يفشل مغلقًا", () => {
  it("خطأ القاعدة رفض لا سماح، ويُسجَّل بلا صاحب المحاولة", async () => {
    consumeRateLimit.mockRejectedValueOnce(new Error("connection refused"));
    expect(await consumeLimits(STEPS, NOW)).toEqual({ allowed: false, scope: null });
    expect(logger.error).toHaveBeenCalledWith("rate_limit.unavailable", expect.anything());
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain(PHONE);
  });

  it("بلا مفتاح خارج المعاينة: رفض بلا أي كتابة", async () => {
    state.key = null;
    expect(await consumeLimits(STEPS, NOW)).toEqual({ allowed: false, scope: null });
    expect(consumeRateLimit).not.toHaveBeenCalled();
  });

  it("بلا مفتاح في معاينة مثبتة: مفتاح عشوائي ثابت لهذه العملية", async () => {
    state.key = null;
    state.preview = true;
    expect((await consumeLimits(STEPS, NOW)).allowed).toBe(true);
    expect(rateLimitKey(RULE, PHONE)).toEqual(rateLimitKey(RULE, PHONE));
  });

  it("فشل التنظيف لا يغيّر القرار", async () => {
    consumeRateLimit.mockResolvedValue({ hits: 1, windowEndsAt: NOW });
    purgeExpiredRateLimits.mockRejectedValue(new Error("lock timeout"));
    expect((await consumeLimits(STEPS, NOW)).allowed).toBe(true);
  });

  it("فشل الرد لا يرمي: يبقى العدّ أشد", async () => {
    releaseRateLimit.mockRejectedValueOnce(new Error("gone"));
    const lease = { key: rateLimitKey(RULE, PHONE), windowEndsAt: NOW, exhausted: false };
    await expect(releaseLimits([lease])).resolves.toBeUndefined();
  });
});

describe("ترتيب الحدود والبصمة", () => {
  it("أول رفض يوقف: الحد التالي لا يُستهلك، ويُعرف من رفض", async () => {
    consumeRateLimit.mockResolvedValueOnce(null);
    expect(await consumeLimits(STEPS, NOW)).toEqual({ allowed: false, scope: RULE.scope });
    expect(consumeRateLimit).toHaveBeenCalledTimes(1);
    expect(releaseRateLimit).not.toHaveBeenCalled();
  });

  it("رفض الحد الثاني يردّ حجز الأول", async () => {
    consumeRateLimit
      .mockResolvedValueOnce({ hits: 2, windowEndsAt: NOW })
      .mockResolvedValueOnce(null);
    expect(await consumeLimits(STEPS, NOW)).toEqual({ allowed: false, scope: OTHER.scope });
    expect(releaseRateLimit).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      rateLimitKey(RULE, PHONE),
      NOW,
    );
  });

  it("بلوغ سقف العنوان اليومي تحذير واحد بلا عنوان، وغيره بلا تحذير", async () => {
    await consumeLimits(STEPS, NOW);
    expect(logger.warn).not.toHaveBeenCalled();
    await consumeLimits([{ rule: { ...RULE, warnWhenReached: true }, subject: PHONE }], NOW);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith("rate_limit.address_cap_reached", {
      scope: RULE.scope,
      limit: RULE.limit,
    });
  });

  it("سبب الرفض: عطل، أو 24 ساعة، أو قصير؛ وكل نطاق 24 ساعة ينتهي بـ.day", () => {
    expect(limitRefusal(null)).toBe("unavailable");
    const rules = [
      OTP_SEND_LIMITS,
      OTP_VERIFY_LIMITS,
      LINK_SEND_LIMITS,
      PARTNER_PIN_LIMITS,
    ].flatMap((group) => Object.values<AuthLimitRule>(group));
    for (const { scope, windowMs } of rules) {
      expect(limitRefusal(scope), scope).toBe(windowMs === 86_400_000 ? "daily" : "short");
    }
  });

  it("المفتاح بصمة لا تحمل الجوال، وتختلف بالنطاق وبالمفتاح السري", async () => {
    await consumeLimits(STEPS, NOW);
    const [first, second] = consumeRateLimit.mock.calls.map(([, key]) => key);
    expect(first?.subjectHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify([first, second])).not.toContain(PHONE.slice(1));
    expect(first?.subjectHash).not.toBe(second?.subjectHash);
    state.key = new Uint8Array(randomBytes(KEY_BYTES));
    expect(rateLimitKey(RULE, PHONE).subjectHash).not.toBe(first?.subjectHash);
  });
});
