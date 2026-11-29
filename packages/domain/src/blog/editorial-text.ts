/**
 * تطبيع النص للمطابقة (القرار 133): يفحص به الخادم أن المقطع المقتبس موجود حرفيًا في صفحة المرجع بعد
 * توحيد ما لا يغيّر المعنى، ويقارن به المخطِّط الموضوع بالمقالات القائمة. لا يُعرض ناتجه لأحد.
 */
const DIACRITICS = /[\u{064B}-\u{065F}\u{0670}\u{06D6}-\u{06ED}]/gu;
const TATWEEL = /\u{0640}/gu;
const ALEF_FORMS = /[\u{0622}\u{0623}\u{0625}\u{0671}]/gu;
const ALEF_MAQSURA = /\u{0649}/gu;
const TEH_MARBUTA = /\u{0629}/gu;
const QUOTES = /[\u{2018}\u{2019}\u{201A}\u{201B}\u{2032}\u{00B4}`]/gu;
const DOUBLE_QUOTES = /[\u{201C}\u{201D}\u{201E}\u{201F}\u{00AB}\u{00BB}\u{2033}]/gu;
const DASHES = /[\u{2010}-\u{2015}\u{2212}]/gu;
const SPACES = /[\s\u{00A0}\u{200B}-\u{200F}\u{2028}\u{2029}\u{202A}-\u{202E}\u{2060}\u{FEFF}]+/gu;
const ELLIPSIS = /\u{2026}/gu;
const DEFINITE_ARTICLE = /^\u{0627}\u{0644}/u;

/** NFKC، وحروف صغيرة، وبلا تشكيل ولا تطويل، وألف واحدة، وعلامات اقتباس وشرطات موحّدة، ومسافة واحدة. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(ALEF_FORMS, "\u{0627}")
    .replace(ALEF_MAQSURA, "\u{064A}")
    .replace(TEH_MARBUTA, "\u{0647}")
    .replace(QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, "-")
    .replace(ELLIPSIS, "...")
    .replace(SPACES, " ")
    .trim();
}

/** أقصر مقطع يُقبل دليلًا: كلمة أو كلمتان توجدان في أي صفحة فلا تثبتان شيئًا. */
export const MIN_EXCERPT_CHARS = 40;

/** هل المقطع (بطول كافٍ) موجود في نص الصفحة بعد التطبيع؟ */
export function excerptFoundIn(pageText: string, excerpt: string): boolean {
  const needle = normalizeForMatch(excerpt);
  return needle.length >= MIN_EXCERPT_CHARS && normalizeForMatch(pageText).includes(needle);
}

const WORD = /[\p{L}\p{N}]+/gu;
const SHORT_WORD = 2;

function words(text: string): Set<string> {
  const found = normalizeForMatch(text).match(WORD) ?? [];
  return new Set(
    found
      .map((word) => word.replace(DEFINITE_ARTICLE, ""))
      .filter((word) => word.length > SHORT_WORD),
  );
}

/** تشابه كلمات نصين (جاكارد) بين 0 و1، بعد التطبيع وحذف «ال» والكلمات القصيرة. */
export function wordOverlap(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) {
    return 0;
  }
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / (left.size + right.size - shared);
}

/** عتبة «يتنافس مع مقال قائم»: نصف الكلمات المميزة مشتركة أو أكثر. */
export const DUPLICATE_OVERLAP = 0.5;
