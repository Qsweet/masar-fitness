import type { MetadataRoute } from "next";
import { ADMIN_PATH } from "@/config/admin";
import { AI_CRAWLERS } from "@/config/crawlers";
import { getEnv } from "@/server/env";
import { clubOrigin, isYallaRequest, yallaOrigin } from "@/server/public-origin";

// الأصل والفهرسة من الإعداد عند الطلب: البناء نفسه يُنشر على أكثر من نطاق
export const dynamic = "force-dynamic";

/**
 * سياسة الزحف بحالتين (القرار 105، يعدّل القرار 9 في هذه النقطة):
 * - **الفهرسة مغلقة (المعاينة):** كل شيء ممنوع لكل زاحف، ولا خريطة تُذكر. فوق ذلك تبقى ترويسة
 *   `X-Robots-Tag: noindex` من `proxy.ts` لكل رد، فمن تجاهل الملف لا يفهرس أيضًا.
 * - **الفهرسة مفتوحة (النطاق الرسمي):** الجميع مسموح، وزواحف الذكاء الاصطناعي مسمّاة صراحةً بالقاعدة
 *   نفسها (بحثًا وجلبًا بطلب مستخدم وتدريبًا، وفاحص إعلانات ChatGPT). الواجهات لا تُزحف، ولوحة التحكم
 *   ممنوعة حين تكون مفتوحة؛ وهي مغلقة لا تُذكر (سطر المنع نفسه كان سيعلن وجودها).
 *
 * لكل مضيف خريطته (القرار 144)، ومضيف يلا ستارت لا يذكر اللوحة لأنها ليست عليه.
 *
 * المجموعة المسمّاة تحل محل `*` لزاحفها (لا تُدمج معها)، فتحمل قواعد المنع نفسها كاملة.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const env = getEnv();
  if (!env.SITE_INDEXABLE) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  const yalla = await isYallaRequest();
  const disallow = env.ADMIN_SECRET_KEY === null || yalla ? ["/api/"] : ["/api/", ADMIN_PATH];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: [...AI_CRAWLERS], allow: "/", disallow },
    ],
    sitemap: `${yalla ? yallaOrigin() : clubOrigin()}/sitemap.xml`,
  };
}
