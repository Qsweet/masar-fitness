/** نموذج باقة الخدمة في اللوحة (القرار 179): هوية وسعر وشروط، بلا أي قيمة افتراضية لما يقرره المالك. */
import {
  parsePrice,
  validateProductIdentity,
  type ProductIdentity,
} from "../catalog/admin/product-draft";
import { IssueList, parseWholeNumber, singleLine, type Validated } from "../field-input";
import { err, ok } from "../result";
import {
  SERVICE_OFFER_LIMITS as LIMITS,
  isServiceCategory,
  type ServiceCategory,
  type ServiceOfferTerms,
  type ServicePackage,
} from "./offer";

export const SERVICE_PACKAGE_KINDS = ["sessions", "period"] as const;

export interface ServicePackageInput {
  readonly category: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly summaryAr: string;
  readonly summaryEn: string;
  readonly sortOrder: string;
  readonly packageKind: string;
  /** المدفوعة وحدها. */
  readonly sessions: string;
  /** المجانية فوق المدفوعة؛ فارغة = صفر. */
  readonly freeSessions: string;
  readonly daysPerWeek: string;
  readonly validityDays: string;
  readonly sessionMinutes: string;
  /** بالريال، شامل الضريبة. */
  readonly price: string;
}

export interface ServicePackageDraft {
  readonly identity: ProductIdentity;
  readonly priceMinor: number;
  readonly terms: ServiceOfferTerms;
}

interface Range {
  readonly min: number;
  readonly max: number;
  readonly reason: string;
}

function parseCount(issues: IssueList, field: string, text: string, range: Range): number {
  const value = parseWholeNumber(text);
  if (value === null || value < range.min || value > range.max) {
    issues.add(field, range.reason);
    return range.min;
  }
  return value;
}

/** المدفوعة والمجانية من حقليهما، والإجمالي مجموعهما وضمن الحد نفسه. */
function parseSessions(issues: IssueList, input: ServicePackageInput): ServicePackage {
  const max = LIMITS.sessionsMax;
  const paid = parseCount(issues, "sessions", input.sessions, {
    min: 1,
    max,
    reason: "service_offer.sessions_invalid",
  });
  const free = isBlank(input.freeSessions)
    ? 0
    : parseCount(issues, "freeSessions", input.freeSessions, {
        min: 0,
        max: max - paid,
        reason: "service_offer.free_sessions_invalid",
      });
  return { kind: "sessions", sessions: paid + free, ...(free > 0 ? { freeSessions: free } : {}) };
}

function isBlank(text: string): boolean {
  return singleLine(text) === "";
}

function parsePackage(issues: IssueList, input: ServicePackageInput): ServicePackage {
  if (input.packageKind === "period") {
    // باقة الأيام بلا عدد جلسات، فلا مجاني فيها. الصفر المكتوب مقبول
    if (!isBlank(input.freeSessions) && parseWholeNumber(input.freeSessions) !== 0) {
      issues.add("freeSessions", "service_offer.free_sessions_period");
    }
    const reason = "service_offer.days_per_week_invalid";
    const range = { min: 1, max: LIMITS.daysPerWeekMax, reason };
    return {
      kind: "period",
      daysPerWeek: parseCount(issues, "daysPerWeek", input.daysPerWeek, range),
    };
  }
  if (input.packageKind !== "sessions") {
    issues.add("packageKind", "service_offer.kind_required");
    return { kind: "sessions", sessions: 1 };
  }
  return parseSessions(issues, input);
}

function parseTerms(
  issues: IssueList,
  category: ServiceCategory,
  input: ServicePackageInput,
): ServiceOfferTerms {
  return {
    category,
    package: parsePackage(issues, input),
    validityDays: parseCount(issues, "validityDays", input.validityDays, {
      min: 1,
      max: LIMITS.validityDaysMax,
      reason: "service_offer.validity_invalid",
    }),
    sessionMinutes: parseCount(issues, "sessionMinutes", input.sessionMinutes, {
      min: LIMITS.sessionMinutesMin,
      max: LIMITS.sessionMinutesMax,
      reason: "service_offer.session_minutes_invalid",
    }),
    // التأهيل خاص دائمًا (القرار 173): اسمه لا يخرج إلى منصة إعلان ولا مزوّد
    private: category === "rehab",
  };
}

/** كل أخطاء الحقول معًا. السعر مطلوب: باقة بلا سعر لا تُحفظ، فلا تُنشر. */
export function validateServicePackage(input: ServicePackageInput): Validated<ServicePackageDraft> {
  const category = singleLine(input.category);
  if (!isServiceCategory(category)) {
    return err([{ field: "category", reason: "service_offer.category_invalid" }]);
  }
  const issues = new IssueList();
  const identity = validateProductIdentity("addon", { ...input, tierAr: "", tierEn: "" });
  const priceMinor = parsePrice(issues, input.price);
  const terms = parseTerms(issues, category, input);
  if (identity.ok && issues.empty) {
    return ok({ identity: identity.value, priceMinor, terms });
  }
  return err([...(identity.ok ? [] : identity.error), ...issues.all]);
}
