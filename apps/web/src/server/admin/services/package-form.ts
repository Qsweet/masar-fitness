import type { ServicePackageRow } from "@masar/db";
import { freeSessionsOf, type ServicePackageInput } from "@masar/domain";
import { moneyParts } from "@/i18n/format";
import type { FormValues } from "../field-form";

/** حقول نموذج باقة الخدمة. الحدود أوسع من المجال عمدًا ليصل الزائد إليه فيُرفض برسالته. */
const TEXT_LENGTH = 400;
const NUMBER_LENGTH = 32;

export const PACKAGE_LIMITS = {
  category: NUMBER_LENGTH,
  nameAr: TEXT_LENGTH,
  nameEn: TEXT_LENGTH,
  summaryAr: TEXT_LENGTH,
  summaryEn: TEXT_LENGTH,
  sortOrder: NUMBER_LENGTH,
  packageKind: NUMBER_LENGTH,
  sessions: NUMBER_LENGTH,
  freeSessions: NUMBER_LENGTH,
  daysPerWeek: NUMBER_LENGTH,
  validityDays: NUMBER_LENGTH,
  sessionMinutes: NUMBER_LENGTH,
  price: NUMBER_LENGTH,
} as const;

const DEFAULT_SORT_ORDER = "0";

export function packageInput(values: FormValues): ServicePackageInput {
  const read = (name: keyof typeof PACKAGE_LIMITS): string => values[name] ?? "";
  return {
    category: read("category"),
    nameAr: read("nameAr"),
    nameEn: read("nameEn"),
    summaryAr: read("summaryAr"),
    summaryEn: read("summaryEn"),
    sortOrder: read("sortOrder").trim() === "" ? DEFAULT_SORT_ORDER : read("sortOrder"),
    packageKind: read("packageKind"),
    sessions: read("sessions"),
    freeSessions: read("freeSessions"),
    daysPerWeek: read("daysPerWeek"),
    validityDays: read("validityDays"),
    sessionMinutes: read("sessionMinutes"),
    price: read("price"),
  };
}

function termsValues({ current }: ServicePackageRow): Record<string, string> {
  if (current === null) {
    return {};
  }
  const { price, terms } = current;
  const { package: pkg } = terms;
  const free = freeSessionsOf(pkg);
  const shape =
    pkg.kind === "sessions"
      ? { sessions: String(pkg.sessions - free), freeSessions: String(free) }
      : { daysPerWeek: String(pkg.daysPerWeek) };
  return {
    category: terms.category,
    packageKind: terms.package.kind,
    ...shape,
    validityDays: String(terms.validityDays),
    sessionMinutes: String(terms.sessionMinutes),
    price: moneyParts(price, "en").amount,
  };
}

/** قيم النموذج من باقة قائمة. */
export function packageValues(row: ServicePackageRow): Record<string, string> {
  return {
    nameAr: row.name.ar,
    nameEn: row.name.en,
    summaryAr: row.summary.ar,
    summaryEn: row.summary.en,
    sortOrder: String(row.sortOrder),
    ...termsValues(row),
  };
}
