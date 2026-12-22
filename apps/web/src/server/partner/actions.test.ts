import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG } from "./throttle";

const KEY_BYTES = 32;
const PARTNER = {
  id: "0193f0a0-0000-7000-8000-000000000001",
  slug: "cafe",
  nameAr: "مقهى",
  nameEn: "Cafe",
};
const CORRECT_PIN = "482913";

const state = vi.hoisted(() => ({
  key: null as Uint8Array | null,
  previewAllowed: false,
  partnerActive: true,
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
    partner: { findUnique: () => Promise.resolve({ active: state.partnerActive }) },
  }),
}));
vi.mock("@masar/db", () => ({
  authenticatePartnerByPin: (_db: unknown, _clubId: string, _slug: string, pin: string) => {
    state.pinChecks += 1;
    return Promise.resolve(pin === CORRECT_PIN ? PARTNER : null);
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

const { loadPartnerPortalData, signInPartnerAction, verifyPartnerVoucherAction } =
  await import("./actions");

beforeEach(() => {
  Reflect.deleteProperty(globalThis, "masarPartnerLimiters");
  state.key = new Uint8Array(randomBytes(KEY_BYTES));
  state.previewAllowed = false;
  state.partnerActive = true;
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

  it("بعد بلوغ الحد يُرفض حتى الرمز الصحيح ولا تُلمس القاعدة", async () => {
    for (let index = 0; index < MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG; index += 1) {
      const wrong = await signInPartnerAction(PARTNER.slug, `00000${String(index)}`, true);
      expect(wrong.ok).toBe(false);
    }
    expect(state.pinChecks).toBe(MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG);
    const locked = await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(locked).toMatchObject({
      ok: false,
      message: "محاولات كثيرة. انتظر قليلًا ثم حاول من جديد.",
    });
    expect(state.pinChecks).toBe(MAX_PARTNER_PIN_ATTEMPTS_PER_SLUG);
    expect(state.jar.size).toBe(0);
  });
});

describe("قبول جلسة الشريك", () => {
  it("جلسة صادرة تُرفض إن غاب المفتاح، أو تغيّر، أو عُطّل الشريك", async () => {
    await signInPartnerAction(PARTNER.slug, CORRECT_PIN, true);
    expect(await loadPartnerPortalData(true)).not.toBeNull();
    state.partnerActive = false;
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.partnerActive = true;
    const issuedWith = state.key;
    state.key = new Uint8Array(randomBytes(KEY_BYTES));
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.key = null;
    expect(await loadPartnerPortalData(true)).toBeNull();
    state.key = issuedWith;
    expect(await loadPartnerPortalData(true)).not.toBeNull();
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
