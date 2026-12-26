import { toAsciiDigits } from "../../digits";

/** نهايات أسطر Word وWindows: ‎CRLF‎ وCR، وفاصل السطر اليدوي (VT) وفاصل الصفحة (FF)، وفواصل Unicode. */
const LINE_BREAKS = /\r\n|[\r\v\f\u0085\u2028\u2029]/gu;
/** محارف بلا عرض (مسافة صفرية ووصلات وعلامات اتجاه): تُحذف قبل ضم المسافات فلا تفصل بين مسافتين. */
const INVISIBLE = /\p{Cf}/gu;
/** كل مسافة أفقية متتالية (غير المنكسرة والضيقة والجدولة والمكررة) مسافة واحدة. */
const SPACES = /[\p{Zs}\t]+/gu;

/**
 * نص ملصوق من Word إلى ما تقبله اللوحة بلا تغيير كلمة: أرقام 0-9، ومسافات عادية، وأسطر `\n`. ثابت
 * عند التكرار، فالمحفوظ هو ما يُعرض ويُنشر. لا يحذف الرموز ‎< > { }‎: يرفضها الفحص باسمها.
 */
export function convertPasted(text: string): string {
  return toAsciiDigits(text).replace(LINE_BREAKS, "\n").replace(INVISIBLE, "").replace(SPACES, " ");
}
