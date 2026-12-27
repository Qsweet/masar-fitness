import { PAYMENT_ENV_VARIABLES, parsePaymentsConfig, type PaymentsConfig } from "@masar/payments";
import { z } from "zod";
import { isSiteIndexable } from "../../config/indexability";
import { isIndexNowKey, isVerificationToken } from "../../config/seo-env";
import { brandEnvProblems } from "./brand-env";

const postgresUrl = z
  .url()
  .refine((value) => /^postgres(ql)?:\/\//.test(value), "must be a postgres:// URL");

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https إلزامي لأي رابط عام. الاستثناء الوحيد عنوان الجهاز نفسه (اختبار البناء الإنتاجي محليًا وفي CI). */
function isSecureOrLoopback(siteUrl: string): boolean {
  const url = new URL(siteUrl);
  return url.protocol === "https:" || LOOPBACK_HOSTS.has(url.hostname);
}

export function isLoopback(siteUrl: string): boolean {
  return LOOPBACK_HOSTS.has(new URL(siteUrl).hostname);
}

const webUrl = z.url().refine((value) => /^https?:\/\//.test(value), "must be an http(s) URL");

/** متغير اختياري: الفارغ كالغائب. */
const optionalText = z
  .string()
  .optional()
  .transform((value) => (value === "" ? undefined : value));

/** رمز تحقق من ملكية الموقع (Search Console وBing وYandex): اختياري، وصيغته محارف آمنة فقط. */
const verificationToken = optionalText.refine(
  (value) => value === undefined || isVerificationToken(value),
  "must be the verification token only (letters, digits, - and _)",
);

const rawSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: postgresUrl,
  /** الرابط العام للموقع بلا شرطة أخيرة، مثل https://example.com */
  SITE_URL: webUrl.transform((value) => value.replace(/\/+$/, "")),
  SITE_INDEXABLE: z.string().optional().transform(isSiteIndexable),
  /** مضيف يلا ستارت المستقل، اسم نطاق فقط (القرار 144). إلزامي في الإنتاج مع ONLINE_ENABLED=yes. */
  YALLA_START_DOMAIN: optionalText.transform((value) => {
    const domain = value?.trim().toLowerCase();
    return domain === "" ? undefined : domain;
  }),
  /** يُقرأ هنا لفحص المضيف فقط؛ بوابة التشغيل في server/online/config.ts. */
  ONLINE_ENABLED: optionalText,
  /** الشراء الإلكتروني: مغلق إلا بالقيمة "true" حرفيًا. */
  CHECKOUT_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  /**
   * معاينة الشراء للمالك على رابط المعاينة: "yes" حرفيًا. تفتح السلة والطلب بلا أي دفع، ولا تُقبل إلا
   * والفهرسة مغلقة ولا مزوّد دفع مضبوط، فلا يُدفع طلب معاينة أبدًا.
   */
  CHECKOUT_PREVIEW: optionalText,
  /**
   * بيع الخدمات وحجز مواعيدها (القرار 173): مغلق إلا بالقيمة "true" حرفيًا، ولا يُفتح والشراء مغلق.
   * مغلقًا: منتج الخدمة غير متاح في أي مسار، ولا حجز.
   */
  SERVICES_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  /** صفحة الشكاوى والاقتراحات وقسمها في اللوحة (القرار 185): مغلقة إلا بالقيمة "true" حرفيًا. */
  COMPLAINTS_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === "true"),
  /** يضبطه النشر (رقم الإصدار أو معرّف الإيداع). */
  APP_VERSION: z.string().min(1).default("dev"),
  /** الدفع الإلكتروني (كلها اختيارية؛ بلا PAYMENTS_MODE لا مزوّد ولا زر دفع). تُفحص في @masar/payments. */
  PAYMENTS_MODE: optionalText,
  PAYMENTS_PROVIDER: optionalText,
  PAYMENTS_MIN_PAYMENT_MINUTES: optionalText,
  MOYASAR_SECRET_KEY: optionalText,
  MOYASAR_WEBHOOK_SECRET: optionalText,
  MOYASAR_HOSTED_PAGE_ORIGIN: optionalText,
  PAYMENTS_FAKE_WEBHOOK_SECRET: optionalText,
  /** إذن صريح ("yes") لتشغيل مزوّد الاختبار على بناء إنتاجي (اختبارات المتصفح على عنوان الجهاز). */
  PAYMENTS_ALLOW_FAKE: optionalText,
  /** إذن صريح ("yes") لفتح الشراء على معاينة عامة بمفاتيح التجربة. ينتظر موافقة المالك (القرار 54). */
  PAYMENTS_PUBLIC_SANDBOX: optionalText,
  /**
   * مفتاح لوحة التحكم: 32 بايتًا base64 (`openssl rand -base64 32`)، يُشفَّر به سر TOTP. غيابه يغلق
   * اللوحة (404)، وقيمة ناقصة أو قصيرة ترفض الإقلاع (docs/ADMIN_DESIGN.md §4.1).
   */
  ADMIN_SECRET_KEY: optionalText,
  /**
   * مجلد الصور المرفوعة على الخادم (docs/ADMIN_A3_SLIDER.md §6.4): مسار مطلق، وحدة `media-data` في
   * الحاوية. بلا قيمة لا رفع ولا خدمة لصور مرفوعة.
   */
  MEDIA_DIR: optionalText,
  /** رفع الصور من اللوحة: "yes" حرفيًا، ويشترط MEDIA_DIR. مطفأ افتراضيًا. */
  MEDIA_UPLOADS: optionalText,
  /**
   * إعلان يدوي قديم ("yes") بوجود نسخة احتياطية. يُعمل به فقط ما دام سجل النسخ الآلي فارغًا
   * (docs/BACKUP.md §9)؛ متى وُجد السجل فهو الحكم.
   */
  BACKUP_CONFIGURED: optionalText,
  /** مجلد سجل النسخ الآلي (وحدة `backup-status` للقراءة فقط): مسار مطلق. بلا قيمة لا سجل يُقرأ. */
  BACKUP_STATUS_DIR: optionalText,
  /**
   * ناقل التحويلات الخادمية (ADMIN_A5_TRACKING §10): "fake" لا يرسل شيئًا لأي منصة (اختبارات المتصفح)،
   * ولا يُقبل إلا على عنوان الجهاز. غيابه = الإرسال الحقيقي حين يفعّل المالك منصة من اللوحة.
   */
  TRACKING_TRANSPORT: z.enum(["live", "fake"]).default("live"),
  /**
   * مفتاح IndexNow (docs/DEPLOYMENT.md): بلا قيمة لا ملف مفتاح ولا إشعار. يُهمل والفهرسة مغلقة.
   * صيغة مرفوضة ترفض الإقلاع بدل إعلان مفتاح لا تقبله المحركات.
   */
  INDEXNOW_KEY: optionalText.refine(
    (value) => value === undefined || isIndexNowKey(value),
    "must be 8-128 characters of letters, digits and dashes",
  ),
  GOOGLE_SITE_VERIFICATION: verificationToken,
  BING_SITE_VERIFICATION: verificationToken,
  YANDEX_SITE_VERIFICATION: verificationToken,
});

type RawEnv = z.infer<typeof rawSchema>;

function pick<K extends keyof RawEnv>(env: RawEnv, keys: readonly K[]): Pick<RawEnv, K> {
  const entries = keys.map((key) => [key, env[key]] as const);
  return Object.fromEntries(entries) as Pick<RawEnv, K>;
}

const CORE_KEYS = [
  "NODE_ENV",
  "DATABASE_URL",
  "SITE_URL",
  "SITE_INDEXABLE",
  "CHECKOUT_ENABLED",
  "SERVICES_ENABLED",
  "COMPLAINTS_ENABLED",
  "APP_VERSION",
] as const;

const EXPLICIT_YES = "yes";
const ADMIN_KEY_BYTES = 32;
/** base64 قياسي لـ32 بايتًا بالضبط: 43 محرفًا وعلامة حشو واحدة. */
const ADMIN_KEY_SHAPE = /^[A-Za-z0-9+/]{43}=$/;

/** يفك مفتاح اللوحة. undefined = غير مضبوط (اللوحة مغلقة)، null = قيمة مرفوضة. */
function decodeAdminKey(raw: string | undefined): Uint8Array | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  const bytes = ADMIN_KEY_SHAPE.test(raw) ? Buffer.from(raw, "base64") : null;
  return bytes?.length === ADMIN_KEY_BYTES ? new Uint8Array(bytes) : null;
}

/** إعدادات محركات البحث (القراران 106 و107): الغائب null. */
function searchEnv(env: RawEnv) {
  return {
    INDEXNOW_KEY: env.INDEXNOW_KEY ?? null,
    SITE_VERIFICATION: {
      google: env.GOOGLE_SITE_VERIFICATION ?? null,
      bing: env.BING_SITE_VERIFICATION ?? null,
      yandex: env.YANDEX_SITE_VERIFICATION ?? null,
    },
  };
}

interface CheckedEnv {
  readonly NODE_ENV: RawEnv["NODE_ENV"];
  readonly SITE_URL: string;
  readonly SITE_INDEXABLE: boolean;
  readonly PAYMENTS: PaymentsConfig;
  readonly PAYMENTS_ALLOW_FAKE: boolean;
  readonly PAYMENTS_PUBLIC_SANDBOX: boolean;
  readonly CHECKOUT_PREVIEW: boolean;
}

/** الدفع الرسمي الحي على النطاق الرسمي: Moyasar live بلا أي أوضاع معاينة أو تجربة. */
function isLiveCheckout(env: CheckedEnv): boolean {
  const { PAYMENTS } = env;
  return (
    PAYMENTS.mode === "live" &&
    PAYMENTS.provider === "moyasar" &&
    !env.CHECKOUT_PREVIEW &&
    !env.PAYMENTS_PUBLIC_SANDBOX
  );
}

/**
 * هل يُسمح بفتح الشراء على رابط عام في الإنتاج؟ إما بالدفع الرسمي الحي (`isLiveCheckout`)
 * أو بإذن معاينة صريح (`isSandboxPreview`) مع فهرسة مغلقة.
 */
function isSandboxPreview(env: CheckedEnv): boolean {
  const { PAYMENTS } = env;
  const sandbox = PAYMENTS.mode === "test" && PAYMENTS.provider === "moyasar";
  return env.PAYMENTS_PUBLIC_SANDBOX && sandbox && !env.SITE_INDEXABLE;
}

/** معاينة الشراء بلا دفع: فهرسة مغلقة ولا مزوّد دفع إطلاقًا. */
function isPaymentFreePreview(env: CheckedEnv): boolean {
  return env.CHECKOUT_PREVIEW && !env.SITE_INDEXABLE && env.PAYMENTS.mode === "off";
}

/**
 * مزوّد الاختبار محاكاة في ذاكرة العملية: عنوان الجهاز نفسه دائمًا، وعلى بناء إنتاجي يلزمه أيضًا إذن
 * صريح `PAYMENTS_ALLOW_FAKE=yes`، فلا يفعّله نشر حقيقي خلف وسيط بخطأ في SITE_URL.
 */
function isFakeAllowed(env: CheckedEnv): boolean {
  if (env.PAYMENTS.mode === "off" || env.PAYMENTS.provider !== "fake") {
    return true;
  }
  return isLoopback(env.SITE_URL) && (env.NODE_ENV !== "production" || env.PAYMENTS_ALLOW_FAKE);
}

const envSchema = rawSchema
  .transform((env, context) => {
    const payments = parsePaymentsConfig(pick(env, PAYMENT_ENV_VARIABLES));
    if (!payments.ok) {
      for (const problem of payments.error) {
        context.addIssue({ code: "custom", path: [problem.variable], message: problem.message });
      }
      return z.NEVER;
    }
    const adminKey = decodeAdminKey(env.ADMIN_SECRET_KEY);
    if (adminKey === null) {
      context.addIssue({
        code: "custom",
        path: ["ADMIN_SECRET_KEY"],
        message: "must be exactly 32 bytes in base64 (openssl rand -base64 32)",
      });
      return z.NEVER;
    }
    const brandProblems = brandEnvProblems({
      siteUrl: env.SITE_URL,
      yallaDomain: env.YALLA_START_DOMAIN,
      onlineEnabled: env.ONLINE_ENABLED === EXPLICIT_YES,
      publicProduction: env.NODE_ENV === "production" && !isLoopback(env.SITE_URL),
    });
    for (const problem of brandProblems) {
      context.addIssue({ code: "custom", path: [problem.variable], message: problem.message });
    }
    // مفاتيح الدفع لا تبقى حقولًا خامًا في الإعداد: تُحمل داخل PAYMENTS وحده
    return {
      ...pick(env, CORE_KEYS),
      YALLA_START_DOMAIN: env.YALLA_START_DOMAIN ?? null,
      PAYMENTS: payments.value,
      PAYMENTS_ALLOW_FAKE: env.PAYMENTS_ALLOW_FAKE === EXPLICIT_YES,
      PAYMENTS_PUBLIC_SANDBOX: env.PAYMENTS_PUBLIC_SANDBOX === EXPLICIT_YES,
      CHECKOUT_PREVIEW: env.CHECKOUT_PREVIEW === EXPLICIT_YES,
      /** مفتاح اللوحة مفكوكًا، أو null واللوحة مغلقة. */
      ADMIN_SECRET_KEY: adminKey ?? null,
      MEDIA_DIR: env.MEDIA_DIR ?? null,
      MEDIA_UPLOADS: env.MEDIA_UPLOADS === EXPLICIT_YES,
      BACKUP_CONFIGURED: env.BACKUP_CONFIGURED === EXPLICIT_YES,
      BACKUP_STATUS_DIR: env.BACKUP_STATUS_DIR ?? null,
      TRACKING_TRANSPORT: env.TRACKING_TRANSPORT,
      ...searchEnv(env),
    };
  })
  .refine((env) => env.NODE_ENV !== "production" || isSecureOrLoopback(env.SITE_URL), {
    path: ["SITE_URL"],
    error: "must use https in production",
  })
  .refine(isFakeAllowed, {
    path: ["PAYMENTS_PROVIDER"],
    error:
      "fake is a local simulation: SITE_URL must be a loopback address, and production builds also need PAYMENTS_ALLOW_FAKE=yes",
  })
  // في الإنتاج: يُفتح الشراء إما بالدفع الرسمي الحي (Moyasar live) على النطاق الرسمي،
  // أو على عنوان الجهاز (اختبار محلي)، أو بمعاينة صريحة غير مفهرسة.
  .refine(
    (env) =>
      env.NODE_ENV !== "production" ||
      !env.CHECKOUT_ENABLED ||
      isLiveCheckout(env) ||
      isLoopback(env.SITE_URL) ||
      isSandboxPreview(env) ||
      isPaymentFreePreview(env),
    {
      path: ["CHECKOUT_ENABLED"],
      error:
        "in production, checkout requires live Moyasar payments (PAYMENTS_MODE=live) or an explicit non-indexed sandbox preview",
    },
  )
  .refine((env) => !env.SERVICES_ENABLED || env.CHECKOUT_ENABLED, {
    path: ["SERVICES_ENABLED"],
    error: "services are sold through checkout: CHECKOUT_ENABLED must be true",
  })
  .refine((env) => env.MEDIA_DIR === null || env.MEDIA_DIR.startsWith("/"), {
    path: ["MEDIA_DIR"],
    error: "must be an absolute path",
  })
  .refine((env) => env.BACKUP_STATUS_DIR === null || env.BACKUP_STATUS_DIR.startsWith("/"), {
    path: ["BACKUP_STATUS_DIR"],
    error: "must be an absolute path",
  })
  .refine((env) => !env.MEDIA_UPLOADS || env.MEDIA_DIR !== null, {
    path: ["MEDIA_UPLOADS"],
    error: "needs MEDIA_DIR: uploaded images are written there",
  })
  .refine((env) => env.TRACKING_TRANSPORT === "live" || isLoopback(env.SITE_URL), {
    path: ["TRACKING_TRANSPORT"],
    error: "fake sends nothing and is for local tests: SITE_URL must be a loopback address",
  })
  // المعاينة لا تجتمع مع فهرسة ولا مع مزوّد دفع: إن ضُبط أحدهما يُرفض الإقلاع بدل تجاهل العلم
  .refine((env) => !env.CHECKOUT_PREVIEW || isPaymentFreePreview(env), {
    path: ["CHECKOUT_PREVIEW"],
    error: "needs SITE_INDEXABLE off and PAYMENTS_MODE off: preview orders are never paid",
  });

export type ServerEnv = z.infer<typeof envSchema>;

export class InvalidEnvError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
    this.name = "InvalidEnvError";
  }
}

/**
 * يتحقق من متغيرات البيئة مرة واحدة عند الإقلاع.
 * رسالة الخطأ تذكر اسم المتغير وسبب الرفض فقط — لا قيمته، حتى لا يتسرب سر إلى السجلات.
 */
export function parseEnv(raw: Readonly<Record<string, string | undefined>>): ServerEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new InvalidEnvError(
      result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    );
  }
  return result.data;
}
