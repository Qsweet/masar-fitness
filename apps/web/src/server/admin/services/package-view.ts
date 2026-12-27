import type { ServicePackageRow } from "@masar/db";
import {
  freeSessionsOf,
  money,
  type ServiceCategory,
  type ServiceOfferTerms,
  type ServicePackageDraft,
} from "@masar/domain";
import { packageText } from "@/components/services/package-view";
import type { AdminDictionary } from "@/i18n/admin";
import { formatAmount } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";

type PackagesText = AdminDictionary["services"]["packages"];

const CURRENCY = "SAR";

/** كلمات الخدمة في اللوحة: «حصة» للتدريب الشخصي و«جلسة» لغيره. */
export function adminUnit(category: ServiceCategory, text: PackagesText) {
  return category === "personal_training" ? text.units.class : text.units.session;
}

/** «عدد الجلسات: 8»، أو «6 حصص + حصتان مجانًا، الإجمالي 8» كما يراها العميل، أو «أيام في الأسبوع: 5». */
export function packageShape(
  terms: Pick<ServiceOfferTerms, "category" | "package">,
  text: PackagesText,
): string {
  const { package: pkg, category } = terms;
  if (pkg.kind === "period") {
    return fill(text.period, { count: formatNumber(pkg.daysPerWeek) });
  }
  return freeSessionsOf(pkg) > 0
    ? packageText(terms, "ar")
    : fill(adminUnit(category, text).count, { count: formatNumber(pkg.sessions) });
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
    fill(adminUnit(terms.category, text).minutes, { count: formatNumber(terms.sessionMinutes) }),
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
    [adminUnit(terms.category, text).length, formatNumber(terms.sessionMinutes)],
    [text.form.price, formatAmount(money(priceMinor, CURRENCY))],
  ];
}
