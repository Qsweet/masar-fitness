import type { ServiceOffering } from "@masar/db";
import type { ServiceOfferTerms, ServicePackage } from "@masar/domain";
import { planOfferView, type PlanOfferView } from "@/components/plans/plan-offer";
import { countText } from "@/i18n/count";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import type { Locale } from "@/i18n/locales";
import type { OfferViewer } from "@/server/services/offerings";

/** «6 جلسات» أو «5 أيام في الأسبوع». */
export function packageText(pkg: ServicePackage, locale: Locale): string {
  const { sessions, weekDays } = defaultDictionary(locale).serviceSales;
  return pkg.kind === "sessions"
    ? countText(pkg.sessions, sessions)
    : countText(pkg.daysPerWeek, weekDays);
}

/** ما تشمله الباقة بأرقامها كما أدخلها المالك: الجلسات أو الأيام، ومدة الجلسة، والصلاحية. */
export function packageTerms(terms: ServiceOfferTerms, locale: Locale): readonly string[] {
  const { serviceSales: services, days } = defaultDictionary(locale);
  return [
    packageText(terms.package, locale),
    fill(services.sessionLength, { minutes: countText(terms.sessionMinutes, services.minutes) }),
    fill(services.validity, { days: countText(terms.validityDays, days) }),
  ];
}

export interface PackageCardView {
  readonly slug: string;
  readonly name: string;
  readonly summary: string;
  readonly terms: readonly string[];
  readonly price: MoneyParts;
  readonly offer: PlanOfferView | undefined;
  /** `sign_in`: رابط الدخول. `condition`: من سجّل دخوله ولا اشتراك ساري له. `yours`: سعره هو. */
  readonly member:
    | { readonly kind: "sign_in" | "condition" }
    | { readonly kind: "yours"; readonly price: MoneyParts }
    | null;
}

function memberLine(
  offering: ServiceOffering,
  viewer: OfferViewer,
  locale: Locale,
): PackageCardView["member"] {
  if (offering.memberPrice === null) {
    return null;
  }
  if (viewer === "member") {
    return { kind: "yours", price: moneyParts(offering.memberPrice, locale) };
  }
  return { kind: viewer === "guest" ? "sign_in" : "condition" };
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
    price: moneyParts(offering.price, locale),
    offer: planOfferView(
      offering.discount === null ? {} : { discount: offering.discount },
      locale,
      now,
    ),
    member: memberLine(offering, viewer, locale),
  }));
}
