import type { CreateAdminPartnerInput, CreateAdminPartnerOfferInput } from "@masar/db";
import {
  OFFER_BENEFIT_KINDS,
  OFFER_ELIGIBILITY_TIERS,
  OFFER_QUOTA_PERIODS,
  OFFER_REDEMPTION_MODES,
  PARTNER_CATEGORIES,
  type Result,
} from "@masar/domain";

/**
 * قراءة نماذج «شركاء المتجر» والتحقق منها: دوال صرفة تعيد المدخل أو سبب الرفض (مفتاح في قاموس الأخطاء).
 * الإجراء يضيف النادي والموظف ثم يكتب.
 */
const MIN_LABEL_LENGTH = 2;
const MAX_TEXT_LENGTH = 200;
const BPS_PER_PERCENT = 100;
const MAX_PERCENT = 100;
const FRACTION_DIGITS = 2;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERCENT_PATTERN = /^(\d{1,3})(?:\.(\d{1,2}))?$/;

export type PartnerInputError =
  | "partners.invalid_partner"
  | "partners.invalid_commission"
  | "partners.invalid_website"
  | "partners.invalid_offer";

type Parsed<T> = Result<T, PartnerInputError>;

const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const fail = (error: PartnerInputError): Parsed<never> => ({ ok: false, error });

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" && value.length <= MAX_TEXT_LENGTH ? value.trim() : "";
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/**
 * نسبة مئوية يكتبها الموظف («5» أو «12.5») إلى نقاط أساس صحيحة (500، 1250) بلا حساب عشري. null لما
 * ليس نسبة بين 0 و100 بخانتين على الأكثر. الفارغ صفر.
 */
export function percentToBps(raw: string): number | null {
  if (raw === "") {
    return 0;
  }
  const match = PERCENT_PATTERN.exec(raw);
  if (match === null) {
    return null;
  }
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(FRACTION_DIGITS, "0"));
  const bps = whole * BPS_PER_PERCENT + fraction;
  return bps <= MAX_PERCENT * BPS_PER_PERCENT ? bps : null;
}

/** عنوان https صالح، أو null للفارغ، أو undefined لما ليس https. */
function httpsUrl(raw: string): string | null | undefined {
  if (raw === "") {
    return null;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export type PartnerFields = Omit<CreateAdminPartnerInput, "clubId" | "actorStaffId">;

export function parsePartnerForm(formData: FormData): Parsed<PartnerFields> {
  const slug = field(formData, "slug").toLowerCase();
  const nameAr = field(formData, "nameAr");
  const cityAr = field(formData, "cityAr");
  const category = field(formData, "category");
  const named = nameAr.length >= MIN_LABEL_LENGTH && cityAr.length >= MIN_LABEL_LENGTH;
  if (!SLUG_PATTERN.test(slug) || !named || !isOneOf(PARTNER_CATEGORIES, category)) {
    return fail("partners.invalid_partner");
  }
  const commissionBps = percentToBps(field(formData, "commissionPercent"));
  if (commissionBps === null) {
    return fail("partners.invalid_commission");
  }
  const websiteUrl = httpsUrl(field(formData, "websiteUrl"));
  if (websiteUrl === undefined) {
    return fail("partners.invalid_website");
  }
  const portalPin = field(formData, "portalPin");
  return ok({
    slug,
    nameAr,
    // لا اسم إنجليزي في النموذج بعد: العربي يظهر في الواجهة الإنجليزية بدل اسم مخترع
    nameEn: nameAr,
    category,
    cityAr,
    cityEn: cityAr,
    websiteUrl,
    commissionBps,
    portalPin: portalPin === "" ? null : portalPin,
  });
}

export type OfferFields = Omit<CreateAdminPartnerOfferInput, "clubId" | "actorStaffId">;

export function parseOfferForm(formData: FormData): Parsed<OfferFields> {
  const partnerId = field(formData, "partnerId");
  const titleAr = field(formData, "titleAr");
  const benefitLabelAr = field(formData, "benefitLabelAr");
  const benefitKind = field(formData, "benefitKind");
  const redemptionMode = field(formData, "redemptionMode");
  const eligibilityTier = field(formData, "eligibilityTier");
  const quotaPeriod = field(formData, "quotaPeriod");
  const labelled = titleAr.length >= MIN_LABEL_LENGTH && benefitLabelAr.length >= MIN_LABEL_LENGTH;
  if (
    !isUuid(partnerId) ||
    !labelled ||
    !isOneOf(OFFER_BENEFIT_KINDS, benefitKind) ||
    !isOneOf(OFFER_REDEMPTION_MODES, redemptionMode) ||
    !isOneOf(OFFER_ELIGIBILITY_TIERS, eligibilityTier) ||
    !isOneOf(OFFER_QUOTA_PERIODS, quotaPeriod)
  ) {
    return fail("partners.invalid_offer");
  }
  const subtitle = field(formData, "subtitleAr");
  const subtitleAr = subtitle === "" ? titleAr : subtitle;
  const sharedCode = field(formData, "sharedCode");
  return ok({
    partnerId,
    titleAr,
    titleEn: titleAr,
    subtitleAr,
    subtitleEn: subtitleAr,
    benefitKind,
    benefitLabelAr,
    benefitLabelEn: benefitLabelAr,
    redemptionMode,
    sharedCode: sharedCode === "" ? null : sharedCode,
    eligibilityTier,
    quotaPeriod,
  });
}
