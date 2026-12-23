import { isPreviewDatabase } from "../config/preview-db";
import { isLoopback, type ServerEnv } from "./env/parse-env";

/** ما يحتاجه القرار من الإعداد، مفصولًا ليُختبر بلا بيئة حقيقية. */
export interface PreviewSignals {
  readonly siteIndexable: boolean;
  readonly siteUrl: string;
  readonly databaseUrl: string;
  readonly checkoutPreview: boolean;
  readonly onlinePreviewFlag: boolean;
  readonly paymentsOff: boolean;
}

/**
 * هل تُفتح اختصارات المعاينة (رمز OTP الظاهر، شحن المحفظة بلا دفع، العضو التجريبي، قسيمة الشريك
 * التفاعلية)؟ القرار يفشل مغلقًا: غياب `SITE_INDEXABLE=true` وحده لا يكفي كما كان، فالنشر الحقيقي
 * غير المفهرس (نطاق مرحلي على قاعدة حية، أو إطفاء الفهرسة مؤقتًا) يبقى مغلقًا.
 * تُفتح فقط بدليل صريح على بيئة غير حقيقية:
 * - عنوان الجهاز نفسه (تطوير محلي واختبارات المتصفح)، أو
 * - `CHECKOUT_PREVIEW` المتحقَّق منه عند الإقلاع (فهرسة مغلقة ودفع مطفأ)، أو
 * - `ONLINE_PREVIEW=yes` على قاعدة المعاينة المعزولة وحدها وبدفع مطفأ.
 */
export function previewShortcutsFor(signals: PreviewSignals): boolean {
  if (signals.siteIndexable) return false;
  if (isLoopback(signals.siteUrl)) return true;
  if (!signals.paymentsOff) return false;
  if (signals.checkoutPreview) return true;
  return signals.onlinePreviewFlag && isPreviewDatabase(new URL(signals.databaseUrl));
}

export function previewSignalsOf(env: ServerEnv): PreviewSignals {
  return {
    siteIndexable: env.SITE_INDEXABLE,
    siteUrl: env.SITE_URL,
    databaseUrl: env.DATABASE_URL,
    checkoutPreview: env.CHECKOUT_PREVIEW,
    onlinePreviewFlag: process.env.ONLINE_PREVIEW === "yes",
    paymentsOff: env.PAYMENTS.mode === "off",
  };
}

/**
 * غياب `ADMIN_SECRET_KEY` لا يمنع الإقلاع (اللوحة مغلقة بلا مفتاح)، لكنه يوقف دخول العملاء والشركاء ومشتركي
 * يلا ستارت: محدِّد المحاولات يفشل مغلقًا بلا مفتاح. خارج المعاينة يجب أن يراه المشغّل عند الإقلاع.
 */
export function signInKeyMissing(env: ServerEnv): boolean {
  return env.ADMIN_SECRET_KEY === null && !previewShortcutsFor(previewSignalsOf(env));
}
