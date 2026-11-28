import type { Metadata } from "next";

export interface SiteVerification {
  readonly google: string | null;
  readonly bing: string | null;
  readonly yandex: string | null;
}

/** اسم وسم التحقق في Bing Webmaster Tools (طريقة «HTML Meta Tag»). */
const BING_META = "msvalidate.01";

/**
 * وسوم التحقق من ملكية الموقع للرئيسية (القرار 107): تُكتب فقط والفهرسة مفتوحة والرمز مضبوط. على المعاينة
 * لا وسم إطلاقًا، فلا تُضاف المعاينة ملكيةً في أدوات المحركات. الطريقة المعتمدة سجل DNS (ملكية نطاق)،
 * والوسم احتياط لمن لا يصل إلى DNS.
 */
export function verificationMetadata(
  indexable: boolean,
  tokens: SiteVerification,
): Pick<Metadata, "verification"> {
  if (!indexable) {
    return {};
  }
  const verification: NonNullable<Metadata["verification"]> = {
    ...(tokens.google === null ? {} : { google: tokens.google }),
    ...(tokens.yandex === null ? {} : { yandex: tokens.yandex }),
    ...(tokens.bing === null ? {} : { other: { [BING_META]: tokens.bing } }),
  };
  return Object.keys(verification).length === 0 ? {} : { verification };
}
