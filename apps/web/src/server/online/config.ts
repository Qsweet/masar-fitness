import { isPreviewDatabase } from "../../config/preview-db";
import "server-only";
import { getEnv } from "../env";
import { logger } from "../logger";
import { hasEncryptionKey } from "./vault";

export const ONLINE_PATH = "/online";
export const DEMO_SLUG = "be-strong-preview";

export function onlinePreview(): boolean {
  if (process.env.ONLINE_PREVIEW !== "yes") return false;
  const env = getEnv();
  const db = new URL(env.DATABASE_URL);
  if (
    !isPreviewDatabase(db) ||
    env.PAYMENTS.mode !== "off" ||
    process.env.SITE_INDEXABLE === "true" ||
    process.env.ONLINE_SALES_ENABLED === "yes"
  ) {
    throw new Error("Invalid isolated online preview configuration");
  }
  return true;
}

export function onlineEnabled(): boolean {
  return onlinePreview() || process.env.ONLINE_ENABLED === "yes";
}

/**
 * هل تُعرض روابط يلا ستارت في موقع النادي وقائمة أسعاره. لا يكفي أن تكون المنصة مفتوحة: الظهور بقرار
 * مستقل (القرار 190)، `ONLINE_CLUB_LINKS=yes`، وبدونه تبقى المنصة على مضيفها تعمل وتبيع بلا مدخل من هنا. ضبط معاينة غير صالح يرمي في `onlinePreview`: صفحة المنصة
 * تبقى ترفضه، أما بقية الموقع (ومنها 404 وllms.txt) فتعدّها مغلقة ولا تسقط.
 */
export function onlineLinkVisible(): boolean {
  try {
    return onlineEnabled() && process.env.ONLINE_CLUB_LINKS === "yes";
  } catch (error) {
    logger.error("online.link_check_failed", { error });
    return false;
  }
}

/** البيع يحتاج مفتاح البيانات أيضًا: كوكي الشراء يُختم به بعد إنشاء الطلب، وبلا مفتاح يبقى طلب معلّق. */
export function onlineSalesOpen(): boolean {
  const preview = onlinePreview();
  if (!hasEncryptionKey()) return false;
  return (
    preview ||
    (onlineEnabled() &&
      process.env.ONLINE_SALES_ENABLED === "yes" &&
      getEnv().PAYMENTS.mode !== "off" &&
      mailConfig() !== null)
  );
}

export function mailConfig() {
  const { ONLINE_MAIL_URL: url, ONLINE_MAIL_TOKEN: token } = process.env;
  return url && token && URL.canParse(url) && new URL(url).protocol === "https:"
    ? { url, token }
    : null;
}
