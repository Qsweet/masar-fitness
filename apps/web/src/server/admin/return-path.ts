import { ADMIN_PATH, ADMIN_RETURN_PARAM, ADMIN_ROUTES } from "@/config/admin";

/**
 * صفحة اللوحة التي يعود إليها الموظف بعد الدخول (القرار 199). القيمة تأتي من رابط أو نموذج، فهي غير
 * موثوقة: يُقبل مسار داخل اللوحة وحده، فلا تحويل مفتوح إلى موقع آخر.
 */
const MAX_RETURN_LENGTH = 512;
/** أصل وهمي لتحليل المسار النسبي: ما يخرج عنه بعد التحليل مرفوض. */
const PARSE_ORIGIN = "http://admin.invalid";
/** نتيجة إجراء سابق وبقايا الموجّه: لا تُعرض رسالة «حُفظ» ثانية بعد الدخول. */
const ONE_TIME_PARAMS = ["done", "notice", "error", "_rsc", ADMIN_RETURN_PARAM] as const;

const GATE_PATHS: readonly string[] = [
  ADMIN_ROUTES.login,
  ADMIN_ROUTES.verify,
  ADMIN_ROUTES.enrol,
  ADMIN_ROUTES.recoveryCodes,
  ADMIN_ROUTES.password,
];

/** صفحات البوابة، وروابط تنفّذ شيئًا بدل أن تعرض صفحة (تنزيل، ورفع، ومعاينة). */
function isNotAPage(pathname: string): boolean {
  return (
    GATE_PATHS.includes(pathname) ||
    pathname.endsWith("/export") ||
    pathname === ADMIN_ROUTES.contentMediaUpload ||
    pathname === ADMIN_ROUTES.contentPreview ||
    pathname.startsWith(`${ADMIN_ROUTES.contentPreview}/`)
  );
}

/** المسار المقبول، أو null فيُفتح أول اللوحة. */
export function safeReturnPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_RETURN_LENGTH) {
    return null;
  }
  if (!raw.startsWith(`${ADMIN_PATH}/`) || !URL.canParse(raw, PARSE_ORIGIN)) {
    return null;
  }
  const url = new URL(raw, PARSE_ORIGIN);
  const inside = url.origin === PARSE_ORIGIN && url.pathname.startsWith(`${ADMIN_PATH}/`);
  if (!inside || isNotAPage(url.pathname)) {
    return null;
  }
  for (const name of ONE_TIME_PARAMS) {
    url.searchParams.delete(name);
  }
  return url.pathname + url.search;
}

/** الخطوتان اللتان تعيدان إلى الصفحة. تغيير الكلمة الإلزامي والتسجيل الأول ينتهيان في أول اللوحة. */
const RETURNING_GATES: readonly string[] = [ADMIN_ROUTES.login, ADMIN_ROUTES.verify];

/** رابط صفحة البوابة ومعه صفحة العودة إن صلحت. */
export function withReturnPath(gate: string, raw: unknown): string {
  const path = RETURNING_GATES.includes(gate) ? safeReturnPath(raw) : null;
  return path === null
    ? gate
    : `${gate}?${new URLSearchParams({ [ADMIN_RETURN_PARAM]: path }).toString()}`;
}
