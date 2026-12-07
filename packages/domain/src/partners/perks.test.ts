import { describe, expect, it } from "vitest";
import {
  computePartnerPeriodKey,
  isMemberEligibleForPerk,
  parsePartnerCodesCsv,
  partnerCategoryImageSrc,
} from "./perks";

const NOW = new Date("2026-12-02T12:00:00Z");
const START = new Date("2026-11-01T00:00:00Z");
const END = new Date("2026-12-31T23:59:59Z");

describe("partner perks eligibility & quota keys", () => {
  it("يولّد مفاتيح فترات ثابتة (مرة واحدة / شهري / أسبوعي ISO)", () => {
    expect(computePartnerPeriodKey("once", NOW)).toBe("once");
    expect(computePartnerPeriodKey("monthly", NOW)).toBe("2026-12");
    expect(computePartnerPeriodKey("weekly", NOW)).toBe("2026-W49");
  });

  it("يسمح لعضو النادي أو يلا ستارت النشط ويمنع غير المشتركين وتجاوز السقف", () => {
    const offer = {
      active: true,
      eligibilityTier: "any_active_member" as const,
      startsAt: START,
      endsAt: END,
    };
    expect(
      isMemberEligibleForPerk(
        offer,
        {
          hasActiveClub: true,
          hasActiveAzm: false,
          hasAnnualClub: false,
          alreadyClaimedInPeriod: false,
        },
        NOW,
      ),
    ).toEqual({ eligible: true });

    expect(
      isMemberEligibleForPerk(
        offer,
        {
          hasActiveClub: false,
          hasActiveAzm: false,
          hasAnnualClub: false,
          alreadyClaimedInPeriod: false,
        },
        NOW,
      ),
    ).toEqual({ eligible: false, reason: "membership_required" });

    expect(
      isMemberEligibleForPerk(
        offer,
        {
          hasActiveClub: true,
          hasActiveAzm: true,
          hasAnnualClub: true,
          alreadyClaimedInPeriod: true,
        },
        NOW,
      ),
    ).toEqual({ eligible: false, reason: "quota_reached" });
  });

  it("يفرض شروط VIP السنوي ويلا ستارت بشكل مستقل", () => {
    const vipOffer = {
      active: true,
      eligibilityTier: "vip_annual" as const,
      startsAt: START,
      endsAt: END,
    };
    expect(
      isMemberEligibleForPerk(
        vipOffer,
        {
          hasActiveClub: true,
          hasActiveAzm: true,
          hasAnnualClub: false,
          alreadyClaimedInPeriod: false,
        },
        NOW,
      ),
    ).toEqual({ eligible: false, reason: "vip_required" });

    expect(
      isMemberEligibleForPerk(
        vipOffer,
        {
          hasActiveClub: true,
          hasActiveAzm: false,
          hasAnnualClub: true,
          alreadyClaimedInPeriod: false,
        },
        NOW,
      ),
    ).toEqual({ eligible: true });
  });

  it("ينظّف ملف CSV للأكواد ويستبعد الترويسات والمكررات والرموز القصيرة", () => {
    const csv = `code\n"msr-pro-01", MSR-PRO-02\nmsr-pro-01;ab;INVALID SPACE\nMSR_999\n`;
    expect(parsePartnerCodesCsv(csv)).toEqual(["MSR-PRO-01", "MSR-PRO-02", "MSR_999"]);
    expect(partnerCategoryImageSrc("meals")).toBe("/store/perk-meals.jpg");
  });
});
