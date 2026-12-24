import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY_BYTES = 32;
const PARTNER = {
  id: "0193f0a0-0000-7000-8000-000000000001",
  slug: "cafe",
  nameAr: "مقهى",
  nameEn: "Cafe",
};
const CORRECT_PIN = "482913";
const LEASES = [{ exhausted: false }];

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  previewAllowed: false,
  sessionLive: true,
  reserved: true,
  limiterDown: false,
  locks: false,
  released: 0,
  revoked: [] as string[],
  jar: new Map<string, string>(),
  pinChecks: 0,
  redeemCalls: 0,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ "x-forwarded-for": "203.0.113.7" })),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value = state.jar.get(name);
        return value === undefined ? undefined : { name, value };
      },
      set: (name: string, value: string) => state.jar.set(name, value),
      delete: (name: string) => state.jar.delete(name),
    }),
}));
vi.mock("../env", () => ({ getEnv: () => ({ ADMIN_SECRET_KEY: state.key }) }));
vi.mock("../preview-mode", () => ({ previewShortcutsAllowed: () => state.previewAllowed }));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    club: { findFirst: () => Promise.resolve({ id: "club-1" }) },
  }),
}));
vi.mock("../rate-limit/shared", () => ({
  releaseLimits: () => {
    state.released += 1;
    return Promise.resolve();
  },
}));
vi.mock("./throttle", () => ({
  reservePartnerPinAttempt: () =>
    Promise.resolve(
      state.reserved
        ? { allowed: true, leases: LEASES }
        : { allowed: false, scope: state.limiterDown ? null : "partner.pin.slug" },
    ),
  reachesPartnerLock: () => state.locks,
}));
const signInPartner = vi.hoisted(() => vi.fn());
vi.mock("@masar/db", () => ({
  signInPartner,
  isPartnerSessionLive: () => Promise.resolve(state.sessionLive),
  revokePartnerSession: (_db: unknown, sessionId: string) => {
    state.revoked.push(sessionId);
    return Promise.resolve();
  },
  listPartnerRedemptions: () => Promise.resolve([]),
  readPartnerDashboardMetrics: () =>
    Promise.resolve({
      totalClaims: 0,
      redeemedCount: 0,
      reportedGmvMinor: 0,
      activeOffersCount: 0,
    }),
  redeemPartnerVoucher: () => {
    state.redeemCalls += 1;
    return Promise.resolve({ ok: true, value: { redemptionId: "r-1", offerTitleAr: "عرض" } });
  },
}));

const {
  loadPartnerPortalData,
  signInPartnerAction,
  signOutPartnerAction,
  verifyPartnerVoucherAction,
} = await import("./actions");

beforeEach(() => {
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.previewAllowed = false;
  state.sessionLive = true;
  state.reserved = true;
  state.limiterDown = false;
  state.locks = false;
  state.released = 0;
  state.revoked = [];
  signInPartner.mockImplementation((_db: unknown, input: { readonly pin: string }) => {
    state.pinChecks += 1;
    return Promise.resolve(
      input.pin === CORRECT_PIN ? { partner: PARTNER, sessionId: "session-1" } : null,
    );
  });
  state.jar.clear();
  state.pinChecks = 0;
  state.redeemCalls = 0;
});

describe("دخول الشريك برمز PIN", () => {
  it("بلا مفتاح توقيع: لا يُفحص رمز ولا تصدر جلسة ولو كان الرمز صحيحًا", async () => {
    state.key = null;
    const result = await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(result.ok).toBe(false);
    expect(state.pinChecks).toBe(0);
    expect(state.jar.size).toBe(0);
  });

  it("الرمز الصحيح يصدر جلسة تُقرأ بعدها", async () => {
    const result = await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(result).toMatchObject({ ok: true, data: { partnerSlug: PARTNER.slug } });
    expect(state.jar.size).toBe(1);
  });

  it("المحاولة الناجحة تُرد إلى الحد، والفاشلة تبقى معدودة", async () => {
    await signInPartnerAction(PARTNER.slug, "000000", true);
    expect(state.released).toBe(0);
    await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(state.released).toBe(1);
  });

  it("تعطّل المحدِّد: «تعذّر التحقق» لا «محاولات كثيرة»", async () => {
    state.reserved = false;
    state.limiterDown = true;
    const refused = await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(refused).toMatchObject({ ok: false, message: "تعذّر التحقق حاليًا." });
    expect(state.pinChecks).toBe(0);
  });

  it("الحد يرفض حتى الرمز الصحيح قبل لمس القاعدة", async () => {
    state.reserved = false;
    const locked = await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(locked).toMatchObject({
      ok: false,
      message: "محاولات كثيرة. انتظر قليلًا ثم حاول من جديد.",
    });
    expect(state.pinChecks).toBe(0);
    expect(state.jar.size).toBe(0);
  });

  it("آخر محاولة قبل القفل تُعلَّم ليسجّل التدقيق القفل", async () => {
    state.locks = true;
    await signInPartnerAction(PARTNER.slug, "000000", true);
    expect(signInPartner).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ ip: "203.0.113.7", locksOnFailure: true }),
    );
  });
});

describe("قبول جلسة الشريك", () => {
  it("جلسة صادرة تُرفض إن غاب المفتاح، أو تغيّر، أو أُلغيت في القاعدة", async () => {
    await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(await loadPartnerPortalData(true)).not.toBeNull();
    state.sessionLive = false;
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.sessionLive = true;
    const issuedWith = state.key;
    state.key = new Uint8Array(randomBytes(KEY_BYTES));
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.key = null;
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.key = issuedWith;
    expect(await loadPartnerPortalData(true)).not.toBeNull();
  });
});

describe("خروج الشريك", () => {
  it("يلغي الجلسة في القاعدة، فنسخة من الكوكي لا تكفي", async () => {
    await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    await signOutPartnerAction();
    expect(state.revoked).toEqual(["session-1"]);
    expect(state.jar.size).toBe(0);
    await signOutPartnerAction();
    expect(state.revoked).toHaveLength(1);
  });
});

describe("التحقق من القسيمة بلا جلسة", () => {
  it("مرفوض ما لم تُفتح اختصارات المعاينة صراحةً، ولا يلمس القاعدة", async () => {
    const refused = await verifyPartnerVoucherAction("MASAR-PERK-x", 50, true);
    expect(refused).toMatchObject({ ok: false, mode: "live" });
    state.previewAllowed = true;
    const preview = await verifyPartnerVoucherAction("MASAR-PERK-x", 50, true);
    expect(preview).toMatchObject({ ok: true, mode: "preview" });
    expect(state.redeemCalls).toBe(0);
  });

  it("بجلسة صحيحة تُستهلك القسيمة من القاعدة", async () => {
    await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    const live = await verifyPartnerVoucherAction("MASAR-PERK-x", 50, true);
    expect(live).toMatchObject({ ok: true, mode: "live" });
    expect(state.redeemCalls).toBe(1);
  });
});
