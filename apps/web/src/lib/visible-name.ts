/**
 * الاسم كما يُحفظ ويُعرض: بلا علامات غير مرئية ولا محارف تحكم، وبمسافة واحدة بين كلماته. اسم كله حشو لا يُرى
 * (محارف بعرض صفر، U+3164، U+2800 وأخواتها) يصير فارغًا، فيرفضه النموذج والخادم بالقاعدة نفسها.
 */
const INVISIBLE = /[\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]/gu;
const CONTROL = /\p{Cc}/gu;
const WHITESPACE_RUN = /\s+/gu;

export function visibleName(value: string): string {
  return value.replace(INVISIBLE, "").replace(CONTROL, " ").replace(WHITESPACE_RUN, " ").trim();
}
