/**
 * ثوابت لوحة التحكم (docs/ADMIN_DESIGN.md §4). بلا اعتماد على الخادم: يقرؤها الوسيط (proxy.ts) أيضًا.
 * حدود المحاولات حماية تقنية؛ قفل الحساب نفسه في المجال (`lockout.ts`) ويُحفظ في القاعدة.
 */
export const ADMIN_PATH = "/admin";

export const ADMIN_ROUTES = {
  home: ADMIN_PATH,
  login: `${ADMIN_PATH}/login`,
  verify: `${ADMIN_PATH}/verify`,
  enrol: `${ADMIN_PATH}/enrol`,
  recoveryCodes: `${ADMIN_PATH}/recovery-codes`,
  password: `${ADMIN_PATH}/password`,
  staff: `${ADMIN_PATH}/staff`,
  staffNew: `${ADMIN_PATH}/staff/new`,
  audit: `${ADMIN_PATH}/audit`,
  account: `${ADMIN_PATH}/account`,
  /** صفحة البحث: بديل لوحة الأوامر بلا JavaScript (ADMIN_REDESIGN §4.3). */
  search: `${ADMIN_PATH}/search`,
  sales: `${ADMIN_PATH}/sales`,
  orders: `${ADMIN_PATH}/sales/orders`,
  abandoned: `${ADMIN_PATH}/sales/abandoned`,
  customers: `${ADMIN_PATH}/sales/customers`,
  /** طلبات الزوار: تذاكر التجربة المجانية واستفسارات «تواصل معنا» (القرار 162). */
  leads: `${ADMIN_PATH}/sales/leads`,
  plans: `${ADMIN_PATH}/sales/plans`,
  plansNew: `${ADMIN_PATH}/sales/plans/new`,
  promotions: `${ADMIN_PATH}/sales/promotions`,
  promotionsNew: `${ADMIN_PATH}/sales/promotions/new`,
  showcase: `${ADMIN_PATH}/sales/offers`,
  showcaseNew: `${ADMIN_PATH}/sales/offers/new`,
  installments: `${ADMIN_PATH}/sales/installments`,
  installmentSettings: `${ADMIN_PATH}/sales/installments/settings`,
  salesSettings: `${ADMIN_PATH}/sales/settings`,
  content: `${ADMIN_PATH}/content`,
  contentTexts: `${ADMIN_PATH}/content/texts`,
  contentPublish: `${ADMIN_PATH}/content/publish`,
  contentHistory: `${ADMIN_PATH}/content/history`,
  contentDiscard: `${ADMIN_PATH}/content/discard`,
  contentPreview: `${ADMIN_PATH}/content/preview`,
  contentPreviewExit: `${ADMIN_PATH}/content/preview/exit`,
  contentSlider: `${ADMIN_PATH}/content/slider`,
  contentSliderNew: `${ADMIN_PATH}/content/slider/new`,
  contentMedia: `${ADMIN_PATH}/content/media`,
  contentMediaUpload: `${ADMIN_PATH}/content/media/upload`,
  contentSettings: `${ADMIN_PATH}/content/settings`,
  blog: `${ADMIN_PATH}/content/blog`,
  blogNew: `${ADMIN_PATH}/content/blog/new`,
  blogLaunch: `${ADMIN_PATH}/content/blog/launch`,
  blogPeople: `${ADMIN_PATH}/content/people`,
  blogPeopleNew: `${ADMIN_PATH}/content/people/new`,
  blogGeneration: `${ADMIN_PATH}/content/generation`,
  integrations: `${ADMIN_PATH}/integrations`,
  online: `${ADMIN_PATH}/online`,
  onlineContent: `${ADMIN_PATH}/online/content`,
  onlinePrograms: `${ADMIN_PATH}/online/programs`,
  onlineCases: `${ADMIN_PATH}/online/cases`,
  onlineEnrollments: `${ADMIN_PATH}/online/enrollments`,
  onlineScans: `${ADMIN_PATH}/online/scans`,
  partners: `${ADMIN_PATH}/partners`,
} as const;

/** صفحة منصة ربط واحدة (‎/admin/integrations/meta‎). */
export function integrationPath(provider: string): string {
  return `${ADMIN_ROUTES.integrations}/${provider}`;
}

export function staffMemberPath(id: string): string {
  return `${ADMIN_ROUTES.staff}/${id}`;
}

export function orderPath(id: string): string {
  return `${ADMIN_ROUTES.orders}/${id}`;
}

export function orderCancelPath(id: string): string {
  return `${orderPath(id)}/cancel`;
}

export function orderSettlePath(id: string): string {
  return `${orderPath(id)}/settle`;
}

/** تأكيد إغلاق حادثة دفع؛ الحادثة في `?incident=`. */
export function orderIncidentPath(id: string): string {
  return `${orderPath(id)}/incident`;
}

/** نسخة العقد الموقّع مع الطلب، لمن يقرأ الطلبات. */
export function orderContractAdminPath(id: string): string {
  return `${orderPath(id)}/contract`;
}

/** تسجيل استرداد كلي تم عند المزوّد، لطلب يلا ستارت. */
export function orderRefundPath(id: string): string {
  return `${orderPath(id)}/refund`;
}

/** خطة تقسيط بمعرّف طلبها، وأفعالها كل فعل بصفحته (القرار 220). */
export function installmentPlanPath(id: string): string {
  return `${ADMIN_ROUTES.installments}/${id}`;
}

export const INSTALLMENT_PLAN_STEPS = ["payment", "reschedule", "end"] as const;
export type InstallmentPlanStep = (typeof INSTALLMENT_PLAN_STEPS)[number];

export function installmentStepPath(id: string, step: InstallmentPlanStep): string {
  return `${installmentPlanPath(id)}/${step}`;
}

export function customerPath(id: string): string {
  return `${ADMIN_ROUTES.customers}/${id}`;
}

export function planPath(id: string): string {
  return `${ADMIN_ROUTES.plans}/${id}`;
}

/** صفحة تأكيد تغيير حالة منتج؛ الإجراء في `?to=`. */
export function planStatusPath(id: string): string {
  return `${planPath(id)}/status`;
}

export function promotionPath(id: string): string {
  return `${ADMIN_ROUTES.promotions}/${id}`;
}

/** صفحة تأكيد تغيير حالة عرض؛ الإجراء في `?to=`. */
export function promotionStatusPath(id: string): string {
  return `${promotionPath(id)}/status`;
}

/** عرض واجهة واحد: نموذجه ومعاينته. */
export function showcaseOfferPath(id: string): string {
  return `${ADMIN_ROUTES.showcase}/${id}`;
}

/** إعداد منظَّم واحد (‎/admin/content/settings/club.hours‎). */
export function contentSettingPath(id: string): string {
  return `${ADMIN_ROUTES.contentSettings}/${id}`;
}

/** نصوص مساحة واحدة من القاموس (‎/admin/content/texts/hero‎). */
export function contentNamespacePath(namespace: string): string {
  return `${ADMIN_ROUTES.contentTexts}/${namespace}`;
}

export function releasePath(id: string): string {
  return `${ADMIN_ROUTES.contentHistory}/${id}`;
}

/** صفحة تأكيد استرجاع إصدار. */
export function releaseRollbackPath(id: string): string {
  return `${releasePath(id)}/rollback`;
}

export function slidePath(id: string): string {
  return `${ADMIN_ROUTES.contentSlider}/${id}`;
}

/** صفحة تأكيد إزالة شريحة من المسودة. */
export function slideRemovePath(id: string): string {
  return `${slidePath(id)}/remove`;
}

export function mediaAssetPath(id: string): string {
  return `${ADMIN_ROUTES.contentMedia}/${id}`;
}

/** هدف المعاينة: المسودة، أو إصدار بمعرّفه. */
export const PREVIEW_DRAFT = "draft";

/** رابط بدء معاينة صفحة عامة (Route Handler يضع الكوكي ثم يحوّل إليها). */
export function contentPreviewHref(target: string, path = "/", locale = "ar"): string {
  const query = new URLSearchParams({ target, path, locale });
  return `${ADMIN_ROUTES.contentPreview}?${query.toString()}`;
}

/** هل المسار داخل اللوحة؟ ‎/admin‎ نفسه وكل ما تحته، لا ‎/administrator‎. */
export function isAdminPath(pathname: string): boolean {
  return pathname === ADMIN_PATH || pathname.startsWith(`${ADMIN_PATH}/`);
}

/**
 * هل ضُبط مفتاح اللوحة في البيئة؟ فحص وجود فقط للوسيط؛ صحة المفتاح (32 بايتًا base64) يفرضها
 * الإقلاع في `parse-env.ts`، فمفتاح فاسد لا يصل إلى هنا أصلًا.
 */
export function isAdminConfigured(rawKey: string | undefined): boolean {
  return rawKey !== undefined && rawKey !== "";
}

/**
 * ترويسة طلب داخلية يضعها الوسيط على مسارات اللوحة المفتوحة فقط (ويحذف ما يرسله العميل بها).
 * قاعدة next.config تعيد كتابة كل ‎/admin‎ بلاها إلى اللغة الافتراضية، أي إلى 404 العامة.
 */
export const ADMIN_OPEN_HEADER = "x-masar-admin-open";
export const ADMIN_OPEN_VALUE = "1";
/** ترويسة داخلية ثانية بالشروط نفسها: مسار الطلب داخل اللوحة، ليعود إليه الموظف بعد الدخول. */
export const ADMIN_PATH_HEADER = "x-masar-admin-path";
/** معامل العودة في رابطي الدخول والتحقق، واسم الحقل المخفي في نموذجيهما. */
export const ADMIN_RETURN_PARAM = "next";

const HEX = 16;

/** حرف واحد كما قد يُكتب في رابط: نفسه، أو مرمَّزًا بالنسبة المئوية بحالتيه (‎a‎ أو ‎%61‎ أو ‎%41‎). */
function anySpelling(letter: string): string {
  const codes = [letter.toLowerCase(), letter.toUpperCase()].map(
    (form) => `%${form.charCodeAt(0).toString(HEX)}`,
  );
  return `(?:${[letter, ...codes].join("|")})`;
}

/**
 * نمط المقطع الأول «admin» بكل كتابة يفكّها الخادم إليه: أي حالة حروف (مطابقة القواعد بلا حساسية)
 * وأي حرف مرمَّز. قاعدة next.config تطابق الرابط الخام، وملفات المسارات تُطابَق بعد فك الترميز، فبلا
 * هذا النمط يصل ‎/%61dmin‎ إلى ملفات اللوحة متجاوزًا القاعدة.
 */
export const ADMIN_SEGMENT_PATTERN = Array.from(ADMIN_PATH.slice(1), anySpelling).join("");

/** ردود اللوحة لا تُخزَّن في أي ذاكرة وسيطة. */
export const NO_STORE_HEADER = { name: "Cache-Control", value: "no-store" } as const;

/**
 * كوكي معاينة المحتوى (ADMIN_A3_CONTENT §8.3): مختوم بمفتاح اللوحة لموظف وهدف، ثلاثون دقيقة، ولا يعمل
 * إلا مع جلسة الموظف نفسه. الوسيط يمنع تخزين أي رد يحمله وفهرسته، صحيحًا كان أو لا.
 */
export const PREVIEW_COOKIE_SECURE = "__Host-masar_preview";
export const PREVIEW_COOKIE_LOCAL = "masar_preview";
export const PREVIEW_COOKIE_NAMES = [PREVIEW_COOKIE_SECURE, PREVIEW_COOKIE_LOCAL] as const;
export const PREVIEW_MAX_AGE_SECONDS = 1_800;
export const PREVIEW_NO_STORE_HEADER = {
  name: "Cache-Control",
  value: "private, no-store",
} as const;

/** اسم كوكي الجلسة: البادئة ‎__Host-‎ تفرض Secure و Path=/ وبلا Domain، ولا تُقبل إلا على https. */
export const ADMIN_COOKIE_SECURE = "__Host-masar_admin";
/** على عنوان الجهاز بـhttp (التطوير واختبار البناء): المتصفح يرفض البادئة بلا https. */
export const ADMIN_COOKIE_LOCAL = "masar_admin";

const MINUTE_MS = 60_000;
const THROTTLE_WINDOW_MINUTES = 10;
export const ADMIN_THROTTLE_WINDOW_MS = THROTTLE_WINDOW_MINUTES * MINUTE_MS;
/** محاولات الدخول من عنوان واحد في النافذة (مكتب النادي كله خلف عنوان واحد). */
export const MAX_LOGIN_ATTEMPTS_PER_IP = 30;
/** محاولات الدخول لبريد واحد في النافذة، من أي عنوان. */
export const MAX_LOGIN_ATTEMPTS_PER_EMAIL = 10;
/** محاولات رموز الخطوة الثانية والاسترجاع لحساب واحد في النافذة (مستقل عن حد الدخول). */
export const MAX_MFA_ATTEMPTS_PER_STAFF = 10;
/** محاولات رموز الخطوة الثانية والاسترجاع من عنوان واحد في النافذة. */
export const MAX_MFA_ATTEMPTS_PER_IP = 30;
/** محاولات كتابة «كلمة المرور الحالية» في «حسابي» لحساب واحد في النافذة. */
export const MAX_CURRENT_PASSWORD_CHECKS_PER_STAFF = 5;
/** بحث بجوال كامل لموظف واحد في النافذة (ADMIN_A2_SALES §6.3): حد تقني يمنع تعداد الأرقام. */
export const MAX_PHONE_LOOKUPS_PER_STAFF = 20;
/** كشف جوال كامل لموظف واحد في النافذة (سؤال المالك 1: ثلاثون في عشر دقائق). */
export const MAX_PHONE_REVEALS_PER_STAFF = 30;
/** محاولات تسجيل دفع يدوي لموظف واحد في النافذة، ناجحة أو مرفوضة. */
export const MAX_MANUAL_SETTLE_ATTEMPTS_PER_STAFF = 10;
/** أحداث الاختبار إلى منصات القياس لكل موظف في النافذة (ADMIN_A5_TRACKING §8): طلب خارجي حقيقي. */
export const MAX_TRACKING_TESTS_PER_STAFF = 10;
export const MAX_ADMIN_THROTTLE_KEYS = 5_000;

/** لا يُحدَّث «آخر نشاط» للجلسة أكثر من مرة في هذه المدة: كتابة واحدة في الدقيقة تكفي لحد الخمول. */
export const SESSION_TOUCH_INTERVAL_MS = MINUTE_MS;

/** أقصى طول يُقبل لحقول النماذج قبل أي معالجة (يرفض الإدخال الضخم قبل التجزئة). */
export const MAX_EMAIL_INPUT_LENGTH = 254;
export const MAX_PASSWORD_INPUT_LENGTH = 512;
export const MAX_CODE_INPUT_LENGTH = 32;
export const MAX_NAME_INPUT_LENGTH = 120;

/** منطقة عرض الأوقات حين لا يُقرأ النادي (لا يحدث لموظف له نادٍ؛ بديل آمن لا خطأ). */
export const FALLBACK_TIMEZONE = "UTC";
/** عدد صفوف سجل التدقيق في الصفحة. */
export const AUDIT_PAGE_SIZE = 25;
/** عدد صفوف قائمة الطلبات في الصفحة، ومداها الزمني الافتراضي بالأيام (اليوم مشمول). */
export const ORDERS_PAGE_SIZE = 25;
export const ORDERS_DEFAULT_RANGE_DAYS = 30;
/** طلبات العميل المعروضة في صفحته (الأحدث أولًا). */
export const CUSTOMER_ORDERS_SHOWN = 50;
/** أقصى نتائج بحث النصوص في الصفحة الواحدة، وأقصى طول لعبارة البحث. */
export const CONTENT_SEARCH_RESULTS = 100;
export const CONTENT_SEARCH_MAX_LENGTH = 80;
/** أقصى طول خام لحقل نص محتوى قبل أي معالجة: أربعة أضعاف أطول نوع (700). */
export const MAX_CONTENT_TEXT_INPUT = 2_800;
/** عمر رمز النشر المختوم بالدقائق، وصفوف سجل الإصدارات في الصفحة. */
export const CONTENT_PUBLISH_TOKEN_MINUTES = 10;
export const CONTENT_HISTORY_PAGE_SIZE = 25;
/** عمر رمز تأكيد الدفع اليدوي المختوم بالدقائق. */
export const SETTLE_TOKEN_MINUTES = 10;
/** اسم مُصدر الرمز كما يظهر في تطبيق التحقق. */
export const TOTP_ISSUER = "Masters Way";

/** كوكي مظهر اللوحة (داكن افتراضيًا): يقرؤه التخطيط الجذري على الخادم، فلا وميض عند التحميل. */
export const ADMIN_THEME_COOKIE = "masar_admin_theme";
export const ADMIN_THEMES = ["dark", "light"] as const;
export type AdminTheme = (typeof ADMIN_THEMES)[number];
export const DEFAULT_ADMIN_THEME: AdminTheme = "dark";

export function parseAdminTheme(value: string | undefined): AdminTheme {
  return ADMIN_THEMES.find((theme) => theme === value) ?? DEFAULT_ADMIN_THEME;
}

/** كثافة اللوحة (ADMIN_REDESIGN §3.2): مريحة افتراضيًا، ومضغوطة تفضيلًا. كوكي يقرؤه الخادم كالمظهر. */
export const ADMIN_DENSITY_COOKIE = "masar_admin_density";
export const ADMIN_DENSITIES = ["comfortable", "compact"] as const;
export type AdminDensity = (typeof ADMIN_DENSITIES)[number];

export function parseAdminDensity(value: string | undefined): AdminDensity {
  return ADMIN_DENSITIES.find((density) => density === value) ?? "comfortable";
}

/** اختصارات لوحة المفاتيح بحرف واحد: تعمل افتراضيًا، ويطفئها الموظف (WCAG 2.1.4). */
export const ADMIN_SHORTCUTS_COOKIE = "masar_admin_shortcuts";
export const ADMIN_SHORTCUTS_OFF = "off";

export function shortcutsEnabled(value: string | undefined): boolean {
  return value !== ADMIN_SHORTCUTS_OFF;
}

/**
 * كوكي طيّ الشريط الجانبي: يكتبه المتصفح عند الضغط ويقرؤه الخادم عند العرض، فيخرج الشريط بحالته
 * من أول بايت. تفضيل عرض لا سر: ليس HttpOnly.
 */
export const ADMIN_NAV_COOKIE = "masar_admin_nav";
export const ADMIN_NAV_COLLAPSED = "collapsed";
export const ADMIN_NAV_EXPANDED = "expanded";
const DAYS_PER_YEAR = 365;
const SECONDS_PER_DAY = 86_400;
/** عمر كوكيَي التفضيل بالثواني. */
export const ADMIN_PREFERENCE_MAX_AGE = DAYS_PER_YEAR * SECONDS_PER_DAY;

/** صفوف «آخر الطلبات» و«آخر النشاط» في «نظرة عامة». */
export const OVERVIEW_RECENT_ORDERS = 5;
export const OVERVIEW_ACTIVITY_ROWS = 8;
