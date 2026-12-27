/**
 * باقة الخدمة (القرار 173): فئتها وشكلها ومدتها كما تُحفظ في `service_offers`. لا سعر هنا: السعر في نسخة
 * التسعير، وهو سعر واحد معلن للجميع. سعر الأعضاء عرض تلقائي بجمهور `active_member` (القرار 181).
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";

export const SERVICE_CATEGORIES = ["swimming", "personal_training", "rehab"] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export function isServiceCategory(value: unknown): value is ServiceCategory {
  return SERVICE_CATEGORIES.some((category) => category === value);
}

/** حدود المعقول كما في قيود القاعدة؛ القيم الفعلية يدخلها المالك. */
export const SERVICE_OFFER_LIMITS = {
  sessionsMax: 366,
  daysPerWeekMax: 7,
  validityDaysMax: 366,
  sessionMinutesMin: 5,
  sessionMinutesMax: 480,
} as const;

/**
 * باقة جلسات معدودة، أو باقة مدة بعدد أيام في الأسبوع. `sessions` هو الإجمالي دائمًا: به وحده يُحسب الحجز
 * والمتبقي. `freeSessions` جزء منه للعرض وللقطة ما اشتُري، وغيابه يعني لا جلسات مجانية (القرار 187).
 */
export type ServicePackage =
  | { readonly kind: "sessions"; readonly sessions: number; readonly freeSessions?: number }
  | { readonly kind: "period"; readonly daysPerWeek: number };

/** الجلسات المجانية ضمن الإجمالي؛ صفر لباقة الأيام. */
export function freeSessionsOf(pkg: ServicePackage): number {
  return pkg.kind === "sessions" ? (pkg.freeSessions ?? 0) : 0;
}

export interface ServiceOfferTerms {
  readonly category: ServiceCategory;
  readonly package: ServicePackage;
  /** أيام الصلاحية من وقت الدفع. */
  readonly validityDays: number;
  readonly sessionMinutes: number;
  /** خاص: اسمه لا يخرج إلى منصة إعلان ولا مزوّد تقسيط ولا نظام آخر. */
  readonly private: boolean;
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function invalid(reason: string, field: string): Result<never, DomainError> {
  return err(new DomainError("validation", reason, { field }));
}

function checkPackage(pkg: ServicePackage): Result<true, DomainError> {
  if (pkg.kind === "sessions") {
    if (!inRange(pkg.sessions, 1, SERVICE_OFFER_LIMITS.sessionsMax)) {
      return invalid("service_offer.sessions_invalid", "sessions");
    }
    // جلسة مدفوعة واحدة على الأقل
    return inRange(freeSessionsOf(pkg), 0, pkg.sessions - 1)
      ? ok(true)
      : invalid("service_offer.free_sessions_invalid", "freeSessions");
  }
  return inRange(pkg.daysPerWeek, 1, SERVICE_OFFER_LIMITS.daysPerWeekMax)
    ? ok(true)
    : invalid("service_offer.days_per_week_invalid", "daysPerWeek");
}

/** يتحقق من شروط الباقة قبل حفظها. التأهيل خاص دائمًا: الاسم وحده يدل على حالة صحية. */
export function checkServiceOffer(
  terms: ServiceOfferTerms,
): Result<ServiceOfferTerms, DomainError> {
  const pkg = checkPackage(terms.package);
  if (!pkg.ok) {
    return pkg;
  }
  if (!inRange(terms.validityDays, 1, SERVICE_OFFER_LIMITS.validityDaysMax)) {
    return invalid("service_offer.validity_invalid", "validityDays");
  }
  const { sessionMinutesMin, sessionMinutesMax } = SERVICE_OFFER_LIMITS;
  if (!inRange(terms.sessionMinutes, sessionMinutesMin, sessionMinutesMax)) {
    return invalid("service_offer.session_minutes_invalid", "sessionMinutes");
  }
  if (terms.category === "rehab" && !terms.private) {
    return invalid("service_offer.rehab_must_be_private", "private");
  }
  return ok(terms);
}
