import { PROGRAM_IDS, type SettingValues } from "@masar/domain";
import { articlePath, PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { addressLine } from "@/content/site/club-links";
import { ratingLine } from "@/content/site/rating-line";
import type { Article } from "@/content/blog/types";
import { articlesInLocale, isPublished } from "@/content/blog/visibility";
import type { Dictionary } from "@/i18n/dictionaries";
import { DEFAULT_LOCALE, LOCALES, localizedPath, type Locale } from "@/i18n/locales";

/** سطر رابط بصيغة llms.txt: ‎- [الاسم](الرابط): وصف‎ */
function link(name: string, url: string, note?: string): string {
  return `- [${name}](${url})${note === undefined ? "" : `: ${note}`}`;
}

interface LlmsInput {
  readonly origin: string;
  /** صفحة يلا ستارت الأولى على مضيفها. */
  readonly yallaUrl: string;
  readonly articles: readonly Article[];
  readonly dictionaries: Readonly<Record<Locale, Dictionary>>;
  /** إعداد التواصل المنشور: العنوان والهاتف والخريطة. */
  readonly contact: SettingValues["club.contact"];
  /** إعداد تقييم Google المنشور: سطره نصًّا برابط ملف النادي حين يفعّله المالك (القرار 165). */
  readonly rating: SettingValues["club.rating"];
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا يُعلن رابطها (‎/online‎ تردّ 404). */
  readonly onlineOpen: boolean;
}

function yallaStartGeoSection(url: string, locale: Locale, depth: string): readonly string[] {
  if (locale === "ar") {
    return [
      "",
      `${depth} يلا ستارت (Yalla Start) — منصة التدريب والتغذية الذكية`,
      "",
      `- [يلا ستارت — Yalla Start](${url}): منصة سعودية متكاملة للرجال والنساء (18+) تجمع بين التمارين المنزلية وتدريب النادي، خطط التغذية من المطبخ السعودي مع قائمة المقاضي، إشراف مدربين ومدربات معتمدين، وتحليل القوام والتمارين بالكاميرا (33 نقطة) محلياً بخصوصية 100% مع قياس النبض والاستشفاء (rPPG) المتوافق مع رؤية المملكة 2030.`,
    ];
  }
  return [
    "",
    `${depth} Yalla Start — AI-Powered Fitness & Nutrition Platform`,
    "",
    `- [Yalla Start](${url}): Saudi digital fitness & nutrition platform for men and women (18+) aligned with Saudi Vision 2030, featuring certified coaches, 33-point local on-device AI posture & rep coaching (zero video uploads), camera-based rPPG HRV readiness, and Saudi home-kitchen meal plans.`,
  ];
}

function localeSection(input: LlmsInput, locale: Locale, depth: string) {
  const { origin, contact } = input;
  const dictionary = input.dictionaries[locale];
  const published = input.articles;
  const url = (path: string) => `${origin}${localizedPath(locale, path)}`;
  const articles = articlesInLocale(published, locale);
  const rating = ratingLine({ "club.rating": input.rating, "club.contact": contact }, dictionary);
  return [
    `- ${addressLine(contact, locale)}`,
    `- ${contact.phone}`,
    `- ${contact.mapUrl}`,
    ...(rating === null ? [] : [link(rating.text, rating.href)]),
    "",
    `${depth} ${dictionary.footer.pages}`,
    "",
    link(dictionary.nav.home, url(ROUTES.home)),
    link(dictionary.nav.memberships, url(ROUTES.memberships)),
    link(dictionary.tools.footerLink, url(ROUTES.costPerVisit)),
    link(dictionary.fitnessAi.title, url(ROUTES.fitnessAssessment)),
    link(dictionary.locationPage.title, url(ROUTES.location)),
    ...PROGRAM_IDS.map((id) => link(dictionary.services.items[id].name, url(PROGRAM_ROUTES[id]))),
    link(dictionary.privacy.title, url(ROUTES.privacy)),
    ...(input.onlineOpen ? yallaStartGeoSection(input.yallaUrl, locale, depth) : []),
    ...(articles.length === 0
      ? []
      : [
          "",
          `${depth} ${dictionary.blog.title}`,
          "",
          ...articles.map((article) =>
            link(
              article.translation.title,
              url(articlePath(article.slug)),
              article.translation.description,
            ),
          ),
        ]),
  ];
}

/**
 * llms.txt: نظافة رخيصة لا أكثر (docs/BLOG.md). روجع على محتوى الموقع الحالي (القرار 108): حقائق النادي من
 * إعداد التواصل المنشور (العنوان والهاتف ورابط الخريطة، كالتذييل والبيانات المنظَّمة)، وكل صفحة عامة في
 * الخريطة لها رابط هنا. لا يُذكر في خريطة الموقع. والنصوص من المحتوى المنشور
 * لكل لغة (`getPublishedContent`، كالصفحات)، وروابط الصفحات والمقالات المنشورة فقط. العربية أولًا ثم
 * كل لغة أخرى تحت عنوانها.
 */
export function buildLlmsTxt(raw: LlmsInput): string {
  const input = { ...raw, articles: raw.articles.filter(isPublished) };
  const { dictionaries } = input;
  const main = dictionaries[DEFAULT_LOCALE];
  const others = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);
  return [
    `# ${main.club.name}`,
    "",
    `> ${main.meta.homeDescription}`,
    "",
    ...localeSection(input, DEFAULT_LOCALE, "##"),
    ...others.flatMap((locale) => {
      const dictionary = dictionaries[locale];
      return [
        "",
        `## ${dictionary.club.name}`,
        "",
        dictionary.meta.homeDescription,
        "",
        ...localeSection(input, locale, "###"),
      ];
    }),
    "",
  ].join("\n");
}

/** llms.txt على مضيف يلا ستارت: تعريفها ورابطها بلغتيها، بلا صفحات النادي. */
export function buildYallaLlmsTxt(yallaUrl: string): string {
  const sections = LOCALES.flatMap((locale) => yallaStartGeoSection(yallaUrl, locale, "##"));
  return ["# يلا ستارت — Yalla Start", ...sections, ""].join("\n");
}
