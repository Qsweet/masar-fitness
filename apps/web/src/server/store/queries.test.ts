import { describe, expect, it, vi } from "vitest";

/** بطاقات المتجر تُسلسَل لكل زائر: الكود المشترك الحقيقي لا يخرج فيها أبدًا (A-05). */
const SECRET_CODE = "PARTNER-REAL-SECRET-77";
const ROW = {
  id: "018f4e2a-0000-7000-8000-0000000000f1",
  partnerNameAr: "مطعم اختبار",
  partnerNameEn: "Test Kitchen",
  cityAr: "بريدة",
  cityEn: "Buraydah",
  category: "meals",
  titleAr: "خصم الوجبات",
  titleEn: "Meal discount",
  subtitleAr: "لكل عضو",
  subtitleEn: "For members",
  benefitKind: "percent_off",
  benefitLabelAr: "خصم 25%",
  benefitLabelEn: "25% off",
  redemptionMode: "shared_code",
  eligibilityTier: "any_active_member",
  quotaPeriod: "monthly",
  sharedCode: SECRET_CODE,
};

vi.mock("@/server/db", () => ({ getDb: () => ({}) }));
const list = vi.fn(() => Promise.resolve([ROW]));
const hasOffer = vi.fn(() => Promise.resolve(true));
const clubId = vi.fn((): Promise<string | null> => Promise.resolve("club-1"));
vi.mock("@masar/db", () => ({
  hasActiveStoreOffer: hasOffer,
  listActiveStoreOffers: list,
  oldestClubId: clubId,
}));
vi.mock("@/server/logger", () => ({ logger: { error: vi.fn() } }));

const { isStoreOpen, loadStoreOfferCards } = await import("./queries");

describe("loadStoreOfferCards", () => {
  it.each([true, false])("لا يرسل الكود المشترك الحقيقي (isArabic=%s)", async (isArabic) => {
    const cards = await loadStoreOfferCards(isArabic);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: ROW.id, redemptionMode: "shared_code" });
    expect(JSON.stringify(cards)).not.toContain(SECRET_CODE);
  });

  it("بلا عرض مفعّل، أو بعطل في القاعدة: لا عروض، ولا نماذج مكانها", async () => {
    list.mockResolvedValueOnce([]);
    expect(await loadStoreOfferCards(true)).toEqual([]);
    list.mockRejectedValueOnce(new Error("down"));
    expect(await loadStoreOfferCards(true)).toEqual([]);
  });
});

describe("isStoreOpen", () => {
  it("مفتوح وفيه عرض مفعّل، بقراءة وجود لا بقائمة العروض", async () => {
    list.mockClear();
    expect(await isStoreOpen()).toBe(true);
    expect(hasOffer).toHaveBeenLastCalledWith(expect.anything(), "club-1");
    expect(list).not.toHaveBeenCalled();
  });

  it("مغلق بلا عرض مفعّل أو بلا نادٍ أو بعطل في القاعدة: لا رابط إلى صفحة «قريبًا»", async () => {
    hasOffer.mockResolvedValueOnce(false);
    expect(await isStoreOpen()).toBe(false);
    clubId.mockResolvedValueOnce(null);
    expect(await isStoreOpen()).toBe(false);
    hasOffer.mockRejectedValueOnce(new Error("down"));
    expect(await isStoreOpen()).toBe(false);
  });
});
