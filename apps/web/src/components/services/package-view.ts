import type { ServiceOffering } from "@masar/db";
import { freeSessionsOf, type ServiceCategory, type ServiceOfferTerms } from "@masar/domain";
import { planOfferView, type PlanOfferView } from "@/components/plans/plan-offer";
import { countText } from "@/i18n/count";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";
import type { OfferViewer } from "@/server/services/offerings";

/** كلمات الخدمة: «جلسة» للتأهيل، و«حصة» للتدريب الشخصي والسباحة كما كتبهما المالك (القرار 218). */
export function serviceUnit(category: ServiceCategory, locale: Locale) {
  const { units } = defaultDictionary(locale).serviceSales;
  return category === "rehab" ? units.session : units.class;
}

type PackageShape = Pick<ServiceOfferTerms, "category" | "package">;

function sessionsText(category: ServiceCategory, total: number, free: number, locale: Locale) {
  const unit = serviceUnit(category, locale);
  return free === 0
    ? countText(total, unit.count)
    : fill(defaultDictionary(locale).serviceSales.withFree, {
        paid: countText(total - free, unit.count),
        free: countText(free, unit.free),
        total: String(total),
      });
}

/** «6 جلسات» أو «6 حصص + حصتان مجانًا، الإجمالي 8» أو «5 أيام في الأسبوع». */
export function packageText({ category, package: pkg }: PackageShape, locale: Locale): string {
  return pkg.kind === "sessions"
    ? sessionsText(category, pkg.sessions, freeSessionsOf(pkg), locale)
    : countText(pkg.daysPerWeek, defaultDictionary(locale).serviceSales.weekDays);
}

/** ما تشمله الباقة بأرقامها كما أدخلها المالك: الجلسات أو الأيام، ومدة الجلسة، والصلاحية. */
export function packageTerms(terms: ServiceOfferTerms, locale: Locale): readonly string[] {
  const { serviceSales: services, days } = defaultDictionary(locale);
  return [
    packageText(terms, locale),
    fill(serviceUnit(terms.category, locale).length, {
      minutes: countText(terms.sessionMinutes, services.minutes),
    }),
    fill(services.validity, { days: countText(terms.validityDays, days) }),
  ];
}

/** عدد الباقة للعين: العنوان الكبير، وشرطة لكل حصة حين تكون بالعدد. */
export interface PackageAmount {
  readonly headline: string;
  readonly track: {
    readonly paid: number;
    readonly free: number;
    readonly paidText: string;
    readonly freeText: string;
  } | null;
}

export function packageAmount(terms: PackageShape, locale: Locale): PackageAmount {
  const { category, package: pkg } = terms;
  if (pkg.kind !== "sessions") {
    return { headline: packageText(terms, locale), track: null };
  }
  const unit = serviceUnit(category, locale);
  const free = freeSessionsOf(pkg);
  const paid = pkg.sessions - free;
  return {
    headline: countText(pkg.sessions, unit.count),
    track: {
      paid,
      free,
      paidText: countText(paid, unit.count),
      freeText: free === 0 ? "" : countText(free, unit.free),
    },
  };
}

export interface PackageCardView {
  readonly slug: string;
  readonly name: string;
  readonly summary: string;
  /** النص الكامل للعدد أولًا («6 حصص + حصتان مجانًا، الإجمالي 8»)، ثم مدة الحصة والصلاحية. */
  readonly terms: readonly string[];
  readonly amount: PackageAmount;
  readonly price: MoneyParts;
  readonly offer: PlanOfferView | undefined;
  /**
   * سعر المشترك معلن للجميع (القرار 218). `sign_in`: رابط الدخول. `condition`: من سجّل دخوله ولا اشتراك ساري
   * له. `yours`: سعره هو.
   */
  readonly member: {
    readonly kind: "sign_in" | "condition" | "yours";
    readonly price: MoneyParts;
  } | null;
}

function memberLine(
  offering: ServiceOffering,
  viewer: OfferViewer,
  locale: Locale,
): PackageCardView["member"] {
  if (offering.memberPrice === null) {
    return null;
  }
  const kinds = { member: "yours", guest: "sign_in", not_member: "condition" } as const;
  return { kind: kinds[viewer], price: moneyParts(offering.memberPrice, locale) };
}

/** بطاقات الباقات: كل رقم من الكتالوج، والسعر المشطوب من عرض حقيقي وحده. */
export function toPackageCards(
  offerings: readonly ServiceOffering[],
  viewer: OfferViewer,
  locale: Locale,
  now = new Date(),
): readonly PackageCardView[] {
  return offerings.map((offering) => ({
    slug: offering.slug,
    name: offering.name[locale],
    summary: offering.summary[locale],
    terms: packageTerms(offering.terms, locale),
    amount: packageAmount(offering.terms, locale),
    price: moneyParts(offering.price, locale),
    offer: planOfferView(
      offering.discount === null ? {} : { discount: offering.discount },
      locale,
      now,
    ),
    member: memberLine(offering, viewer, locale),
  }));
}
