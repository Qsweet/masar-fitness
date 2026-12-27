import { toAsciiDigits } from "../digits";

/**
 * الرقم المرجعي للشكوى: ‎CMP-XXXX-XXXX-XXXX‎، اثنا عشر محرفًا عشوائيًا (60 بتًا) من أبجدية Crockford. لا
 * تسلسل فيه ولا تاريخ ولا تصنيف: من يحمل رقمًا لا يعرف رقم غيره ولا عدد الشكاوى.
 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PREFIX = "CMP";
const GROUP = 4;
/** بايت عشوائي لكل محرف: 256 من مضاعفات 32، فلا محرف أرجح من غيره. */
export const COMPLAINT_REFERENCE_BYTES = 12;
export const COMPLAINT_REFERENCE_PATTERN = /^CMP(?:-[0-9A-HJKMNP-TV-Z]{4}){3}$/;

function grouped(code: string): string {
  const groups = code.match(new RegExp(`.{${String(GROUP)}}`, "g")) ?? [];
  return [PREFIX, ...groups].join("-");
}

/** المستدعي يمرر عشوائية تعموية؛ عدد غير صحيح من البايتات خطأ برمجي. */
export function complaintReference(random: Uint8Array): string {
  if (random.length !== COMPLAINT_REFERENCE_BYTES) {
    throw new Error("complaint reference needs exactly 12 random bytes");
  }
  return grouped(Array.from(random, (byte) => ALPHABET[byte % ALPHABET.length] ?? "").join(""));
}

/**
 * ما كتبه العميل أو الموظف بصيغته المحفوظة، أو null. يُقبل بأي حالة أحرف وبلا شرطات وبأرقام عربية، والحروف
 * الملتبسة تُقرأ كما في Crockford (O صفر، وI وL واحد).
 */
export function parseComplaintReference(typed: string): string | null {
  const compact = toAsciiDigits(typed)
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "");
  const full = PREFIX.length + COMPLAINT_REFERENCE_BYTES;
  const code =
    compact.length === full && compact.startsWith(PREFIX) ? compact.slice(PREFIX.length) : compact;
  if (code.length !== COMPLAINT_REFERENCE_BYTES) {
    return null;
  }
  const reference = grouped(code.replace(/O/g, "0").replace(/[IL]/g, "1"));
  return COMPLAINT_REFERENCE_PATTERN.test(reference) ? reference : null;
}
