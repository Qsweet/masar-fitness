import { LEGAL_SETTING_IDS } from "@/components/pages/legal-page";
import { isLegalPageLive } from "@/content/site/legal-live";
import { LEGAL_ROUTES, ROUTES } from "@/config/routes";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import { getVisibleArticles, hasVisibleBlog } from "./blog";
import { getMembershipPlans } from "./catalog";
import { getPublishedContent } from "./content/site-content";

/**
 * هل وجهة تحويل قديم حية الآن؟ الصفحتان القانونيتان حين نشرهما المالك، وصفحة الباقة حين تُعرض باقتها
 * للبيع، والمدونة ومقالها حين لهما مقال ظاهر بالعربية (الموقع القديم عربي)، وما سواها حي دائمًا. تُحمَّل عند مطابقة رابط قديم وحدها، فطلبات
 * الموقع العادية لا تدفع ثمنها.
 */
const BLOG_PREFIX = `${ROUTES.blog}/`;
const PLAN_PREFIX = `${ROUTES.memberships}/`;

export async function legacyLiveness(): Promise<(path: string) => boolean> {
  const [{ settings }, plans, articles, blogLive] = await Promise.all([
    getPublishedContent(DEFAULT_LOCALE),
    getMembershipPlans(),
    getVisibleArticles(),
    hasVisibleBlog(DEFAULT_LOCALE),
  ]);
  const planSlugs = new Set(plans.map((plan) => plan.slug));
  const legal: Readonly<Record<string, boolean>> = {
    [LEGAL_ROUTES.terms]: isLegalPageLive(settings[LEGAL_SETTING_IDS.terms]),
    [LEGAL_ROUTES.returns]: isLegalPageLive(settings[LEGAL_SETTING_IDS.returns]),
  };
  return (path) => {
    if (Object.hasOwn(legal, path)) {
      return legal[path] === true;
    }
    if (path === ROUTES.blog) {
      return blogLive;
    }
    if (path.startsWith(PLAN_PREFIX)) {
      return planSlugs.has(path.slice(PLAN_PREFIX.length));
    }
    if (path.startsWith(BLOG_PREFIX)) {
      const slug = path.slice(BLOG_PREFIX.length);
      const article = articles.find((candidate) => candidate.slug === slug);
      return article?.translations[DEFAULT_LOCALE] !== undefined;
    }
    return true;
  };
}
