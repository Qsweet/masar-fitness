import { ADMIN_PATH, ADMIN_PREFERENCE_MAX_AGE } from "@/config/admin";

/**
 * المجموعات المطوية في تنقل اللوحة: تفضيل عرض للموظف نفسه على جهازه، في كوكي يقرؤه الخادم فيرسم
 * الشريط كما تُرك بلا وميض. لا يغيّر ما يراه الموظف من أقسام (ذلك في nav-model.ts بصلاحياته).
 */
export const NAV_FOLDS_COOKIE = "masar_admin_nav_folds";
const SEPARATOR = ".";
const GROUP_ID = /^[a-z]+$/;
/** الكوكي يكتبه المتصفح فلا يُوثق بطوله ولا بعدد ما فيه: ما زاد يُهمل قبل التحليل وبعده. */
const MAX_COOKIE_LENGTH = 128;
const MAX_FOLDS = 16;

/** معرّفات المجموعات المطوية من قيمة الكوكي؛ ما ليس معرّفًا سليمًا يُهمل، بحدّ للطول والعدد. */
export function parseFolds(value: string | undefined): ReadonlySet<string> {
  const ids = (value ?? "")
    .slice(0, MAX_COOKIE_LENGTH)
    .split(SEPARATOR)
    .filter((id) => GROUP_ID.test(id));
  return new Set(ids.slice(0, MAX_FOLDS));
}

/**
 * قيمة الكوكي كما يمررها الخادم إلى الواجهة: معرّفات المجموعات المعروفة وحدها بترتيب ثابت. لا يصل
 * نص الكوكي الخام إلى خاصية مكوّن ولا إلى حمولة الصفحة.
 */
export function knownFolds(value: string | undefined, known: readonly string[]): string {
  const folds = parseFolds(value);
  return serializeFolds(new Set(known.filter((id) => folds.has(id))));
}

export function serializeFolds(folds: ReadonlySet<string>): string {
  return [...folds].sort().join(SEPARATOR);
}

export function toggleFold(folds: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(folds);
  if (!next.delete(id)) {
    next.add(id);
  }
  return next;
}

/** قيمة كوكي المجموعات المطوية من نص `document.cookie`. */
export function readFoldsCookie(cookies: string): string {
  const prefix = `${NAV_FOLDS_COOKIE}=`;
  const entry = cookies.split("; ").find((part) => part.startsWith(prefix));
  return entry === undefined ? "" : entry.slice(prefix.length);
}

export function foldsCookie(folds: ReadonlySet<string>, secure: boolean): string {
  const tail = secure ? "; Secure" : "";
  return `${NAV_FOLDS_COOKIE}=${serializeFolds(folds)}; Path=${ADMIN_PATH}; Max-Age=${String(ADMIN_PREFERENCE_MAX_AGE)}; SameSite=Lax${tail}`;
}
