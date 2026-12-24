import type {
  OfferBenefitKind,
  OfferEligibilityTier,
  OfferQuotaPeriod,
  OfferRedemptionMode,
  PartnerCategory,
} from "@masar/domain";
import type { PartnerPinState } from "./portal-access";

export interface AdminPartnerOfferRow {
  readonly id: string;
  readonly partnerId: string;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly benefitKind: OfferBenefitKind;
  readonly benefitLabelAr: string;
  readonly benefitLabelEn: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly sharedCode: string | null;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly quotaPeriod: OfferQuotaPeriod;
  readonly active: boolean;
  readonly availableCodesCount: number;
  readonly totalClaimsCount: number;
  readonly redeemedCount: number;
  readonly gmvMinor: number;
}

export interface AdminPartnerRow {
  readonly id: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly category: PartnerCategory;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly websiteUrl: string | null;
  readonly commissionBps: number;
  readonly pinState: PartnerPinState;
  readonly active: boolean;
  readonly offers: readonly AdminPartnerOfferRow[];
}

export interface CreateAdminPartnerInput {
  readonly clubId: string;
  readonly actorStaffId: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly category: PartnerCategory;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly websiteUrl?: string | null;
  readonly commissionBps?: number;
  readonly portalPin?: string | null;
}

export interface CreateAdminPartnerOfferInput {
  readonly clubId: string;
  readonly actorStaffId: string;
  readonly partnerId: string;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly benefitKind: OfferBenefitKind;
  readonly benefitLabelAr: string;
  readonly benefitLabelEn: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly sharedCode?: string | null;
  readonly eligibilityTier: OfferEligibilityTier;
  readonly quotaPeriod: OfferQuotaPeriod;
}
