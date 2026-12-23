import type { AdminPartnerOfferRow, AdminPartnerRow } from "@masar/db";
import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { summarizePartners } from "./summary";

function offer(over: Partial<AdminPartnerOfferRow>): AdminPartnerOfferRow {
  return {
    id: "o",
    partnerId: "p",
    titleAr: "عرض",
    titleEn: "Offer",
    subtitleAr: "",
    subtitleEn: "",
    benefitKind: "percentage_discount",
    benefitLabelAr: "خصم",
    benefitLabelEn: "Off",
    redemptionMode: "unique_code",
    sharedCode: null,
    eligibilityTier: "any_active_member",
    quotaPeriod: "monthly",
    active: true,
    availableCodesCount: 0,
    totalClaimsCount: 0,
    redeemedCount: 0,
    gmvMinor: 0,
    ...over,
  };
}

function partner(active: boolean, offers: readonly AdminPartnerOfferRow[]): AdminPartnerRow {
  return {
    id: "p",
    slug: "p",
    nameAr: "شريك",
    nameEn: "Partner",
    category: "meals",
    cityAr: "الرياض",
    cityEn: "Riyadh",
    websiteUrl: null,
    commissionBps: 0,
    hasPortalPin: false,
    active,
    offers,
  };
}

describe("summarizePartners", () => {
  it("is all zeros for no partners", () => {
    expect(summarizePartners([])).toEqual({
      partners: 0,
      activePartners: 0,
      offers: 0,
      activeOffers: 0,
      availableCodes: 0,
      redeemed: 0,
      sales: money(0),
    });
  });

  it("adds offers across partners and counts only active ones as active", () => {
    const summary = summarizePartners([
      partner(true, [
        offer({ availableCodesCount: 40, redeemedCount: 3, gmvMinor: 45_000 }),
        offer({ active: false, availableCodesCount: 5, redeemedCount: 1, gmvMinor: 5_050 }),
      ]),
      partner(false, [offer({ redeemedCount: 2, gmvMinor: 10_000 })]),
    ]);
    expect(summary).toEqual({
      partners: 2,
      activePartners: 1,
      offers: 3,
      activeOffers: 2,
      availableCodes: 45,
      redeemed: 6,
      sales: money(60_050),
    });
  });
});
