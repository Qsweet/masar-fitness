/**
 * لا بيانات عميل للنموذج (القرار 130): المدخلات موضوعات القائمة والمقالات العامة والمراجع العامة وحدها،
 * والمنسّق يفحص كل طلب قبل إرساله بهذه الأنماط سدًّا أخيرًا (نص كتبه المدير في القائمة مثلًا). وجود
 * أحدها يوقف الدورة `personal_data` قبل أي إرسال.
 */
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/u;
/** جوال سعودي محلي أو دولي، بمسافات أو شرطات بين الخانات أو بلاها */
const SAUDI_MOBILE = /(?:(?:\+|00)?966[\s-]?|(?<!\d)0)5(?:[\s-]?\d){8}(?!\d)/u;
/** هوية وطنية أو إقامة: عشر خانات تبدأ بـ1 أو 2 */
const NATIONAL_ID = /(?<!\d)[12]\d{9}(?!\d)/u;

const ARABIC_DIGITS = /[\u{0660}-\u{0669}\u{06F0}-\u{06F9}]/gu;

function asciiDigits(text: string): string {
  return text.replace(ARABIC_DIGITS, (digit) => String((digit.codePointAt(0) ?? 0) % 16));
}

export function containsPersonalData(text: string): boolean {
  const ascii = asciiDigits(text);
  return EMAIL.test(ascii) || SAUDI_MOBILE.test(ascii) || NATIONAL_ID.test(ascii);
}
