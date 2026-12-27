import {
  PROGRAM_IDS,
  type AreaHours,
  type MembershipPass,
  type MembershipPlan,
  type SettingValues,
} from "@masar/domain";
import { hoursRows } from "@/components/home/hours-view";
import { durationText } from "@/components/plans/plan-view";
import { CLUB_FACTS } from "@/config/club-facts";
import { articlePath, PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import { addressLine } from "@/content/site/club-links";
import { ratingLine } from "@/content/site/rating-line";
import type { Article } from "@/content/blog/types";
import { articlesInLocale, isPublished } from "@/content/blog/visibility";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { formatPassDays, plainMoneyText } from "@/i18n/format";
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
  /** إعداد الأوقات المنشور: المعتاد لا الفترات الخاصة. */
  readonly hours: Pick<SettingValues["club.hours"], "gym" | "pool">;
  /** الاشتراكات المعروضة للبيع الآن بترتيبها. */
  readonly plans: readonly Pick<MembershipPlan, "name" | "paidMonths" | "bonusMonths" | "price">[];
  /** تذاكر اليوم والأسبوع المعروضة الآن. */
  readonly passes: readonly Pick<MembershipPass, "name" | "paidDays" | "price">[];
  /** منصة يلا ستارت مفتوحة؛ مغلقةً لا يُعلن رابطها (‎/online‎ تردّ 404). */
  readonly onlineOpen: boolean;
}

function yallaStartGeoSection(url: string, locale: Locale, depth: string): readonly string[] {
  if (locale === "ar") {
    return [
      "",
      `${depth} يلا ستارت (Yalla Start)`,
      "",
      `- [يلا ستارت](${url}): برنامج تدريب وتغذية أونلاين من نادي مسار الأبطال، للرجال والنساء من 18 عامًا فأكثر. فيه تمارين للمنزل والنادي، ووجبات من المطبخ السعودي مع قائمة المقاضي، ومتابعة مدربين ومدربات. تحليل القوام والتمارين بالكاميرا يجري على جهاز المشترك.`,
    ];
  }
  return [
    "",
    `${depth} Yalla Start`,
    "",
    `- [Yalla Start](${url}): an online training and nutrition programme from Masters Way for men and women aged 18 and over. Home and gym workouts, Saudi home-kitchen meals with a shopping list, and follow-up by coaches. Camera analysis of posture and exercises runs on the subscriber's device.`,
  ];
}

/** سطر أوقات واحد: «النادي: السبت – الخميس 6:00 ص – 2:00 ص، الجمعة …». */
function hoursLine(name: string, area: AreaHours, dictionary: Dictionary, locale: Locale): string {
  const rows = hoursRows(area, dictionary).map((row) => `${row.days} ${row.range}`);
  return `- ${name}: ${rows.join(locale === "ar" ? "، " : ", ")}`;
}

/** حقائق الزيارة: لمن النادي، وأوقاته المعتادة. */
function visitFacts({ hours }: LlmsInput, dictionary: Dictionary, locale: Locale): string[] {
  const { age } = dictionary.plan.terms;
  const copy = dictionary.hours;
  return [
    `- ${age.title}: ${fill(age.line, { age: String(CLUB_FACTS.minimumAge) })}`,
    hoursLine(copy.club, hours.gym, dictionary, locale),
    hoursLine(copy.pool, hours.pool, dictionary, locale),
  ];
}

/** جدول الأسعار المعروضة الآن من الكتالوج نفسه الذي ترسم منه الصفحات؛ بلا اشتراك معروض لا جدول. */
function priceTable(
  { plans, passes }: Pick<LlmsInput, "plans" | "passes">,
  { dictionary, locale, depth }: { dictionary: Dictionary; locale: Locale; depth: string },
): string[] {
  if (plans.length + passes.length === 0) {
    return [];
  }
  const { table } = dictionary.llms;
  return [
    "",
    `${depth} ${dictionary.meta.membershipsTitle}`,
    "",
    `| ${table.plan} | ${table.duration} | ${table.price} |`,
    "| --- | --- | --- |",
    ...plans.map(
      (plan) =>
        `| ${plan.name[locale]} | ${durationText(plan, locale)} | ${plainMoneyText(plan.price, locale)} |`,
    ),
    ...passes.map(
      (pass) =>
        `| ${pass.name[locale]} | ${formatPassDays(pass.paidDays, locale)} | ${plainMoneyText(pass.price, locale)} |`,
    ),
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
    ...visitFacts(input, dictionary, locale),
    ...(rating === null ? [] : [link(rating.text, rating.href)]),
    ...priceTable(input, { dictionary, locale, depth }),
    "",
    `${depth} ${dictionary.footer.pages}`,
    "",
    link(dictionary.nav.home, url(ROUTES.home)),
    link(dictionary.nav.memberships, url(ROUTES.memberships)),
    link(dictionary.facilitiesPage.title, url(ROUTES.facilities)),
    link(dictionary.tools.footerLink, url(ROUTES.costPerVisit)),
    link(dictionary.fitnessCheck.title, url(ROUTES.fitnessAssessment)),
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
