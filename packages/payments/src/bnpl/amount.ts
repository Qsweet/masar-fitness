const HALALA_PER_SAR = 100;
const FRACTION_DIGITS = 2;
/** أرقام عشرية صريحة فقط، حتى خانتين: لا إشارة ولا أُس ولا فراغ ولا فواصل آلاف. */
const MAJOR_AMOUNT_PATTERN = /^(\d{1,9})(?:\.(\d{1,2}))?$/u;

function parseMajorText(text: string): number | null {
  const match = MAJOR_AMOUNT_PATTERN.exec(text);
  if (match === null) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(FRACTION_DIGITS, "0"));
  return whole * HALALA_PER_SAR + fraction;
}

/**
 * يحوّل مبلغ المزوّد بالوحدة الكبرى إلى هللات صحيحة بتحليل نصي (بلا ضرب عشري عائم).
 * يقبل نصًّا عشريًّا (Tabby) أو رقم JSON منتهيًا (Tamara)، ويرفض بـnull كل ما عداهما: غير رقمي،
 * سالب، NaN، أو أكثر من خانتين عشريتين.
 */
export function parseMajorAmount(value: unknown): number | null {
  if (typeof value === "string") return parseMajorText(value);
  if (typeof value === "number" && Number.isFinite(value)) return parseMajorText(String(value));
  return null;
}

/** الهللات الصحيحة نصًّا بالريال بخانتين، بحساب صحيح لا عائم. */
export function minorToMajorText(amountMinor: number): string {
  const whole = Math.trunc(amountMinor / HALALA_PER_SAR);
  const fraction = String(amountMinor % HALALA_PER_SAR).padStart(FRACTION_DIGITS, "0");
  return `${String(whole)}.${fraction}`;
}
