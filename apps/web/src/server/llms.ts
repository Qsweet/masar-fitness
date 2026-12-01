import { PROGRAM_IDS, type SettingValues } from "@masar/domain";
import { articlePath, ONLINE_PATH, PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { addressLine } from "@/content/site/club-links";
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
  readonly articles: readonly Article[];
  readonly dictionaries: Readonly<Record<Locale, Dictionary>>;
  /** إعداد التواصل المنشور: العنوان والهاتف والخريطة. */
  readonly contact: SettingValues["club.contact"];
}

function localeSection(input: LlmsInput, locale: Locale, depth: string) {
  const { origin, contact } = input;
  const dictionary = input.dictionaries[locale];
  const published = input.articles;
  const url = (path: string) => `${origin}${localizedPath(locale, path)}`;
  const articles = articlesInLocale(published, locale);
  return [
    `- ${addressLine(contact, locale)}`,
    `- ${contact.phone}`,
    `- ${contact.mapUrl}`,
    "",
    `${depth} ${dictionary.footer.pages}`,
    "",
    link(dictionary.nav.home, url(ROUTES.home)),
    link(dictionary.nav.memberships, url(ROUTES.memberships)),
    link(dictionary.nav.online, `${origin}${ONLINE_PATH}`),
    link(dictionary.tools.footerLink, url(ROUTES.costPerVisit)),
    link(dictionary.locationPage.title, url(ROUTES.location)),
    ...PROGRAM_IDS.map((id) => link(dictionary.services.items[id].name, url(PROGRAM_ROUTES[id]))),
    link(dictionary.privacy.title, url(ROUTES.privacy)),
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
