import { PAY_PLAN_PARAM } from "./payments";
/**
 * مسارات الموقع الثابتة بلا بادئة لغة. المصدر الواحد للروابط الداخلية في المحتوى:
 * رابط داخلي في مقال يجب أن يكون أحد هذه أو مقالًا في المدونة (انظر content/blog/validate.ts).
 * صفحات الاشتراكات الفردية ليست هنا عمدًا: معرّفاتها من القاعدة وقد تتغير، والمقال يوصي بها عبر مكوّن التوصية.
 */
export const ROUTES = {
  home: "/",
  memberships: "/memberships",
  blog: "/blog",
  costPerVisit: "/tools/cost-per-visit",
  fitnessAssessment: "/tools/fitness-assessment",
  privacy: "/privacy",
  facilities: "/facilities",
  location: "/location",
  personalTraining: "/programs/personal-training",
  rehab: "/programs/rehab",
  swimming: "/programs/adult-swimming",
  trial: "/trial",
} as const;

/**
 * الصفحتان القانونيتان خارج ROUTES عمدًا: لا تُفتحان ولا تُربطان ولا تدخلان خريطة الموقع حتى ينشرهما
 * المالك من اللوحة باعتماده (`legal.terms` و`legal.returns`).
 */
export const LEGAL_ROUTES = { terms: "/terms", returns: "/returns" } as const;
export type LegalPage = keyof typeof LEGAL_ROUTES;

/** شروط يلا ستارت وسياسة استردادها على مضيفها (`legal.yallaTerms` و`legal.yallaReturns`، القرار 177). */
export const YALLA_LEGAL_ROUTES = { terms: "/online/terms", returns: "/online/returns" } as const;

/**
 * صفحة العقد المنشور لكل علامة (`legal.contract` و`legal.yallaContract`، القرار 183): 404 قبل النشر، ولا تُفهرس
 * ولا تدخل الخريطة ولا التذييل. يصل إليها من صفحة الدفع.
 */
export const CONTRACT_ROUTES = { club: "/contract", yalla: "/online/contract" } as const;

/** شروط التقسيط المنشورة (`legal.installments`، القرار 220): 404 قبل النشر، ولا تُفهرس. يصل إليها من صفحة الدفع. */
export const INSTALLMENT_TERMS_ROUTE = "/installment-terms";

/** نسخ المشترك الموقّعة في يلا ستارت: لصاحب كوكي الشراء أو جلسة الحساب وحدهما. */
export const YALLA_SIGNED_CONTRACT_PATH = "/online/signed-contract";
/** التجربة المجانية (القرار 184): 404 حتى يفعّلها المالك. */
export const YALLA_TRIAL_PATH = "/online/trial";

const YALLA_LEGAL_PATHS: readonly string[] = [
  ...Object.values(YALLA_LEGAL_ROUTES),
  CONTRACT_ROUTES.yalla,
];

/** شاشات يلا ستارت التي نصها كله من اللوحة: الصفحتان القانونيتان والعقد. */
export type YallaPublicText = LegalPage | "contract";

export function isYallaPublicText(screen: string): screen is YallaPublicText {
  return screen === "contract" || Object.hasOwn(YALLA_LEGAL_ROUTES, screen);
}

/** هل المسار (بلا بادئة لغة) صفحة قانونية ليلا ستارت؟ */
export function isYallaLegalPath(path: string): boolean {
  return YALLA_LEGAL_PATHS.includes(path);
}

/** صفحات البرامج بمعرّف إعدادها. */
export const PROGRAM_ROUTES = {
  personalTraining: "/programs/personal-training",
  rehab: "/programs/rehab",
  swimming: "/programs/adult-swimming",
} as const;

export const STATIC_PATHS: readonly string[] = Object.values(ROUTES);

export function articlePath(slug: string): string {
  return `${ROUTES.blog}/${slug}`;
}

/** صفحة شخص حقيقي (مؤلف أو مراجع، القرار 123): تظهر نشطًا موافقًا فقط. */
export const TEAM_PREFIX = "/team";

export function personPath(slug: string): string {
  return `${TEAM_PREFIX}/${slug}`;
}

export function planPath(slug: string): string {
  return `${ROUTES.memberships}/${slug}`;
}

/** متجر الشركاء: خارج ROUTES لأنه لا يُفهرس ولا يدخل الخريطة إلا وفيه عرض مفعّل. */
export const STORE_PATH = "/store";

/** السلة: خلف علم الشراء وغير مفهرسة، فليست في ROUTES (خريطة الموقع وروابط المحتوى). */
export const CART_PATH = "/cart";

/** بوابة حساب المشترك (غير مفهرسة). */
export const ACCOUNT_PATH = "/account";

/** الشكاوى والاقتراحات (القرار 185): خلف علمها وغير مفهرسة، فليست في ROUTES. */
export const COMPLAINT_ROUTES = { form: "/complaints", status: "/complaints/status" } as const;

/** حجز التجربة المجانية. */
export const TRIAL_PATH = ROUTES.trial;

/** منصة يلا ستارت للاشتراكات الرقمية أونلاين. */
export const ONLINE_PATH = "/online";

/** معامل حساب المشترك: باقة الخدمة التي يرجع إلى دفعها بعد الدخول (القرار 219). معرّف لا رابط، فلا تحويل خارجيًا. */
export const RETURN_TO_CHECKOUT_PARAM = "buy";

export function memberSignInPath(slug: string, payPlan?: string): string {
  const plan = payPlan === undefined ? "" : `&${PAY_PLAN_PARAM}=${payPlan}`;
  return `${ACCOUNT_PATH}?${RETURN_TO_CHECKOUT_PARAM}=${slug}${plan}`;
}
