import "server-only";
import { isPreviewDatabase } from "../config/preview-db";
import { getEnv } from "./env";
import { isLoopback } from "./env/parse-env";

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

export function previewShortcutsAllowed(): boolean {
  const env = getEnv();
  return previewShortcutsFor({
    siteIndexable: env.SITE_INDEXABLE,
    siteUrl: env.SITE_URL,
    databaseUrl: env.DATABASE_URL,
    checkoutPreview: env.CHECKOUT_PREVIEW,
    onlinePreviewFlag: process.env.ONLINE_PREVIEW === "yes",
    paymentsOff: env.PAYMENTS.mode === "off",
  });
}
