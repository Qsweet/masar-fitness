import { beforeEach, describe, expect, it, vi } from "vitest";

/** متجر الشركاء: الزائر بلا جلسة لا يُعامل كالعضو التجريبي إلا في معاينة مثبتة (SEC-01). */
const OFFER_ID = "018f4e2a-0000-7000-8000-0000000000f1";
const previewShortcutsAllowed = vi.fn(() => false);
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed }));
const cookieValue = vi.fn((): string | undefined => undefined);
let host = "club.example";
vi.mock("@/server/env", () => ({
  getEnv: () => ({ SITE_URL: "https://club.example", YALLA_START_DOMAIN: "yalla.example" }),
}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers({ host })),
  cookies: () =>
    Promise.resolve({
      get: () => (cookieValue() === undefined ? undefined : { value: cookieValue() }),
    }),
}));
const findDemoCustomer = vi.fn((): Promise<unknown> => Promise.resolve({ id: "demo-customer" }));
const findOffer = vi.fn((): Promise<unknown> => Promise.resolve(null));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    customer: { findFirst: findDemoCustomer },
    partnerOffer: { findUnique: findOffer },
  }),
}));
const readCustomerSession = vi.fn((): Promise<unknown> => Promise.resolve(null));
const claimPartnerOffer = vi.fn();
vi.mock("@masar/db", () => ({ readCustomerSession, claimPartnerOffer }));
const VOUCHER_KEY = new Uint8Array([1]);
vi.mock("@/server/env", () => ({ getEnv: () => ({ ADMIN_SECRET_KEY: VOUCHER_KEY }) }));
const loadMemberEligibilityFlags = vi.fn();
vi.mock("./eligibility", () => ({ loadMemberEligibilityFlags }));

const { claimStorePerkAction } = await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  previewShortcutsAllowed.mockReturnValue(false);
  cookieValue.mockReturnValue(undefined);
  readCustomerSession.mockResolvedValue(null);
});

describe("claimStorePerkAction: هوية المطالِب", () => {
  it("زائر بلا جلسة وخارج المعاينة (ولو الفهرسة مطفأة): يُطلب الدخول ولا يُبحث عن العضو التجريبي", async () => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    const result = await claimStorePerkAction(OFFER_ID, true);
    vi.unstubAllEnvs();
    expect(result).toMatchObject({ ok: false, code: null, qrToken: null });
    expect(result.message).toContain("سجّل الدخول");
    expect(findDemoCustomer).not.toHaveBeenCalled();
    expect(findOffer).not.toHaveBeenCalled();
    expect(claimPartnerOffer).not.toHaveBeenCalled();
  });

  it("زائر بلا جلسة في معاينة مثبتة: يُعامل كالعضو التجريبي", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    await claimStorePerkAction(OFFER_ID, true);
    expect(findDemoCustomer).toHaveBeenCalledTimes(1);
    expect(findOffer).toHaveBeenCalledTimes(1);
  });

  it("جلسة عميل صالحة: هويته هو، ولا يُسأل عن المعاينة", async () => {
    cookieValue.mockReturnValue("session-token");
    readCustomerSession.mockResolvedValue({ customerId: "real-customer" });
    await claimStorePerkAction(OFFER_ID, true);
    expect(previewShortcutsAllowed).not.toHaveBeenCalled();
    expect(findDemoCustomer).not.toHaveBeenCalled();
    expect(findOffer).toHaveBeenCalledTimes(1);
  });

  it("الجلسة نفسها على مضيف يلا ستارت لا تُقبل (القرار 144)", async () => {
    host = "yalla.example";
    cookieValue.mockReturnValue("session-token");
    readCustomerSession.mockResolvedValue({ customerId: "real-customer" });
    const result = await claimStorePerkAction(OFFER_ID, true);
    host = "club.example";
    expect(result.message).toContain("سجّل الدخول");
    expect(readCustomerSession).not.toHaveBeenCalled();
  });
});

describe("claimStorePerkAction: قسيمة QR معادة (EA-048)", () => {
  const perk = { redemptionId: "r1", codeIssued: null, replayed: true };

  async function claimReplayed(value: object) {
    cookieValue.mockReturnValue("session-token");
    readCustomerSession.mockResolvedValue({ customerId: "c1" });
    findOffer.mockResolvedValue({
      id: OFFER_ID,
      active: true,
      eligibilityTier: "any_active_member",
      quotaPeriod: "once",
      startsAt: new Date(0),
      endsAt: null,
    });
    loadMemberEligibilityFlags.mockResolvedValue({
      hasActiveClub: true,
      hasActiveAzm: false,
      hasAnnualClub: false,
    });
    claimPartnerOffer.mockResolvedValue({ ok: true, value });
    return claimStorePerkAction(OFFER_ID, true);
  }

  it("يمرر مفتاح الاشتقاق ويعيد الرمز نفسه", async () => {
    const result = await claimReplayed({ ...perk, qrToken: "MASAR-PERK-x", status: "claimed" });
    expect(claimPartnerOffer.mock.calls[0]?.[1]).toMatchObject({ voucherKey: VOUCHER_KEY });
    expect(result).toMatchObject({ ok: true, qrToken: "MASAR-PERK-x" });
    expect(result.message).toContain("تم استرجاع");
  });

  it("المستعملة وغير القابلة للعرض: رسالة صادقة لا «تم الاسترجاع»", async () => {
    const used = await claimReplayed({ ...perk, qrToken: null, status: "redeemed" });
    expect(used.message).toContain("استُعملت");
    const hidden = await claimReplayed({ ...perk, qrToken: null, status: "claimed" });
    expect(hidden.message).toContain("ما زالت صالحة");
  });
});
