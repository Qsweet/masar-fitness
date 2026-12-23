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

vi.mock("@/server/db", () => ({
  getDb: () => ({ club: { findFirst: () => Promise.resolve({ id: "club-1" }) } }),
}));
vi.mock("@masar/db", () => ({ listActiveStoreOffers: () => Promise.resolve([ROW]) }));

const { loadStoreOfferCards } = await import("./queries");

describe("loadStoreOfferCards", () => {
  it.each([true, false])("لا يرسل الكود المشترك الحقيقي (isArabic=%s)", async (isArabic) => {
    const cards = await loadStoreOfferCards(isArabic);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: ROW.id, isLiveDb: true, redemptionMode: "shared_code" });
    expect(JSON.stringify(cards)).not.toContain(SECRET_CODE);
  });
});
