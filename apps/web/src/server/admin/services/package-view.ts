import type { ServicePackageRow } from "@masar/db";
import { money, type ServiceOfferTerms, type ServicePackageDraft } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";

type PackagesText = AdminDictionary["services"]["packages"];

const CURRENCY = "SAR";

/** «عدد الجلسات: 8» أو «أيام في الأسبوع: 5». */
export function packageShape(terms: ServiceOfferTerms, text: PackagesText): string {
  return terms.package.kind === "sessions"
    ? fill(text.sessions, { count: formatNumber(terms.package.sessions) })
    : fill(text.period, { count: formatNumber(terms.package.daysPerWeek) });
}

/** سطر الشروط في القائمة. */
export function termsLine(row: ServicePackageRow, text: PackagesText): string {
  if (row.current === null) {
    return text.noTerms;
  }
  const { terms } = row.current;
  return [
    packageShape(terms, text),
    fill(text.validity, { count: formatNumber(terms.validityDays) }),
    fill(text.minutes, { count: formatNumber(terms.sessionMinutes) }),
  ].join("، ");
}

/** السعر ثم الشروط في صفحة التأكيد: ما سيُعرض للبيع بعينه. */
export function offerLine(row: ServicePackageRow, text: PackagesText): string {
  const terms = termsLine(row, text);
  return row.current === null ? terms : `${formatAmount(row.current.price)}، ${terms}`;
}

/** ما سيُحفظ على باقة معروضة، كما قرأه الخادم. */
export function packageReview(
  { identity, priceMinor, terms }: ServicePackageDraft,
  dictionary: AdminDictionary,
): readonly (readonly [string, string])[] {
  const text = dictionary.services.packages;
  return [
    [text.form.nameAr, identity.name.ar],
    [text.form.packageKind, packageShape(terms, text)],
    [text.form.validityDays, formatNumber(terms.validityDays)],
    [text.form.sessionMinutes, formatNumber(terms.sessionMinutes)],
    [text.form.price, formatAmount(money(priceMinor, CURRENCY))],
  ];
}
