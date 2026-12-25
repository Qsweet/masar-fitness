import { describe, expect, it } from "vitest";
import { parseOfferForm, parsePartnerForm, percentToBps } from "./input";

const PARTNER_ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

function form(fields: Readonly<Record<string, string>>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

const PARTNER = { slug: "Healthy-Bowl", nameAr: "هيلثي بول", category: "meals", cityAr: "الرياض" };
const OFFER = {
  partnerId: PARTNER_ID,
  titleAr: "خصم على الوجبات",
  benefitLabelAr: "خصم 25%",
  benefitKind: "percentage_discount",
  redemptionMode: "qr_voucher",
  eligibilityTier: "any_active_member",
  quotaPeriod: "monthly",
};

describe("percentToBps", () => {
  it("converts whole and fractional percents to integer basis points", () => {
    expect(percentToBps("")).toBe(0);
    expect(percentToBps("5")).toBe(500);
    expect(percentToBps("12.5")).toBe(1250);
    expect(percentToBps("0.07")).toBe(7);
    expect(percentToBps("100")).toBe(10_000);
  });

  it("rejects what is not a percent between 0 and 100 with two decimals at most", () => {
    for (const raw of ["100.01", "101", "-1", "5.123", "5%", "abc", "1e2", " 5"]) {
      expect(percentToBps(raw)).toBeNull();
    }
  });
});

describe("parsePartnerForm", () => {
  it("normalises the slug and leaves optional fields empty", () => {
    const parsed = parsePartnerForm(form(PARTNER));
    expect(parsed).toEqual({
      ok: true,
      value: {
        slug: "healthy-bowl",
        nameAr: "هيلثي بول",
        nameEn: "هيلثي بول",
        category: "meals",
        cityAr: "الرياض",
        // لا حقل للمدينة الإنجليزية في النموذج: القيمة المنشورة، لا الاسم العربي
        cityEn: "Riyadh",
        websiteUrl: null,
        commissionBps: 0,
        portalPin: null,
      },
    });
  });

  it("names the reason for each rejected field", () => {
    const reason = (extra: Readonly<Record<string, string>>) => {
      const parsed = parsePartnerForm(form({ ...PARTNER, ...extra }));
      return parsed.ok ? null : parsed.error;
    };
    expect(reason({ slug: "healthy bowl" })).toBe("partners.invalid_partner");
    expect(reason({ category: "cars" })).toBe("partners.invalid_partner");
    expect(reason({ cityAr: "" })).toBe("partners.invalid_partner");
    expect(reason({ commissionPercent: "250" })).toBe("partners.invalid_commission");
    expect(reason({ websiteUrl: "http://example.com" })).toBe("partners.invalid_website");
    expect(reason({ websiteUrl: "javascript:alert(1)" })).toBe("partners.invalid_website");
    expect(reason({ websiteUrl: "https://example.com", commissionPercent: "7.5" })).toBeNull();
    expect(reason({ websiteUrl: `https://example.com/${"a".repeat(200)}` })).toBe(
      "partners.invalid_website",
    );
    // رمز لا تقبله قاعدة الرمز الجديد يُرفض، لا يُسقَط فيُنشأ الشريك بلا رمز
    expect(reason({ portalPin: "4829" })).toBe("partners.invalid_pin");
    expect(reason({ portalPin: "12345678" })).toBe("partners.invalid_pin");
    expect(reason({ portalPin: "4829137".padEnd(65, "x") })).toBe("partners.invalid_pin");
    expect(reason({ portalPin: "48291375" })).toBeNull();
  });
});

describe("parseOfferForm", () => {
  it("falls back to the title when the subtitle is empty", () => {
    const parsed = parseOfferForm(form(OFFER));
    expect(parsed.ok && parsed.value.subtitleAr).toBe("خصم على الوجبات");
    expect(parsed.ok && parsed.value.sharedCode).toBeNull();
  });

  it("rejects an unknown rule value or a partner id that is not a uuid", () => {
    expect(parseOfferForm(form({ ...OFFER, partnerId: "1" })).ok).toBe(false);
    expect(parseOfferForm(form({ ...OFFER, redemptionMode: "barcode" })).ok).toBe(false);
    expect(parseOfferForm(form({ ...OFFER, titleAr: "خ" })).ok).toBe(false);
  });
});
