import "server-only";
import { z } from "zod";
import { landing as defaultCopy } from "@/i18n/dictionaries/online-landing-ar";
import { getDb } from "../db";

export const YALLA_CMS_ENTRY_KEY = "setting:yallastart.cms";
export const YALLA_CMS_LOCALE = "*";

type CmsTx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

const MAX_SHORT = 160;
const MAX_LONG = 500;
const MAX_URL = 300;
const MAX_SCORE = 16;
const MAX_FEATURES = 6;
const MAX_STEPS = 3;
const MAX_FAQS = 6;

const safeImagePath = z
  .string()
  .trim()
  .min(1)
  .max(MAX_URL)
  .refine(
    (v) => v.startsWith("/") || v.startsWith("https://"),
    "يجب أن يبدأ مسار الصورة بـ / أو https://",
  );

export const yallaCmsSchema = z.object({
  hero: z.object({
    kicker: z.string().trim().min(1).max(MAX_SHORT),
    title: z.string().trim().min(1).max(MAX_SHORT),
    subtitle: z.string().trim().min(1).max(MAX_LONG),
    primaryCtaMale: z.string().trim().min(1).max(MAX_SHORT),
    primaryCtaFemale: z.string().trim().min(1).max(MAX_SHORT),
    secondaryCta: z.string().trim().min(1).max(MAX_SHORT),
    trustStrip: z.string().trim().min(1).max(MAX_LONG),
    heroImageMale: safeImagePath,
    heroImageFemale: safeImagePath,
    readinessScore: z.string().trim().min(1).max(MAX_SCORE),
  }),
  whySection: z.object({
    title: z.string().trim().min(1).max(MAX_SHORT),
    subtitle: z.string().trim().min(1).max(MAX_LONG),
    items: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(MAX_SHORT),
          desc: z.string().trim().min(1).max(MAX_LONG),
        }),
      )
      .min(1)
      .max(MAX_FEATURES),
  }),
  howSection: z.object({
    title: z.string().trim().min(1).max(MAX_SHORT),
    torsoImage: safeImagePath,
    steps: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(MAX_SHORT),
          desc: z.string().trim().min(1).max(MAX_LONG),
        }),
      )
      .min(1)
      .max(MAX_STEPS),
  }),
  pricing: z.object({
    title: z.string().trim().min(1).max(MAX_SHORT),
    subtitle: z.string().trim().min(1).max(MAX_LONG),
    popularBadge: z.string().trim().min(1).max(MAX_SHORT),
    tier1Features: z.array(z.string().trim().min(1).max(MAX_SHORT)).min(1).max(MAX_FEATURES),
    tier2Features: z.array(z.string().trim().min(1).max(MAX_SHORT)).min(1).max(MAX_FEATURES),
    tier3Features: z.array(z.string().trim().min(1).max(MAX_SHORT)).min(1).max(MAX_FEATURES),
  }),
  faqs: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(MAX_SHORT),
        answer: z.string().trim().min(1).max(MAX_LONG),
      }),
    )
    .min(1)
    .max(MAX_FAQS),
  bottomCta: z.object({
    titleMale: z.string().trim().min(1).max(MAX_SHORT),
    titleFemale: z.string().trim().min(1).max(MAX_SHORT),
    subtitle: z.string().trim().min(1).max(MAX_LONG),
    ctaMale: z.string().trim().min(1).max(MAX_SHORT),
    ctaFemale: z.string().trim().min(1).max(MAX_SHORT),
  }),
  seo: z.object({
    metaTitle: z.string().trim().min(1).max(MAX_SHORT),
    metaDescription: z.string().trim().min(1).max(MAX_LONG),
    ogImage: safeImagePath,
  }),
});

export type YallaCmsConfig = z.infer<typeof yallaCmsSchema>;

export const DEFAULT_YALLA_CMS: YallaCmsConfig = {
  hero: {
    kicker: "يلا ستارت · بإشراف مدربين معتمدين",
    title: "جسمك. هدفك. خطتك.",
    subtitle:
      "تمارين، تغذية من مطبخك السعودي، متابعة مدربين معتمدين، وذكاء اصطناعي يحلّل حركتك بـ 33 نقطة في مكان واحد.",
    primaryCtaMale: "ابدأ الآن ←",
    primaryCtaFemale: "ابدئي الآن ←",
    secondaryCta: "اعرف خطتك",
    trustStrip: defaultCopy.trustStrip,
    heroImageMale: "/online/yalla-start-lime-holo-hero.jpg",
    heroImageFemale: "/online/twin-female-front.jpg",
    readinessScore: "92%",
  },
  whySection: {
    title: "ليش يلا ستارت؟",
    subtitle:
      "منصة سعودية متكاملة تجمع بين دقة الذكاء الاصطناعي وإشراف المدربين المعتمدين للرجال والنساء.",
    items: [
      {
        title: "الذكاء الاصطناعي بـ 33 نقطة",
        desc: "يحلل قوامك وأداءك من كاميرا جوالك محلياً بدون رفع أي فيديو ويصمم خطتك.",
      },
      {
        title: "متابعة المدرب المختص",
        desc: "مدربون ومدربات معتمدون يراجعون تطورك ويجاوبون استفساراتك خطوة بخطوة.",
      },
      {
        title: "خطة غذائية من مطبخك",
        desc: "نظام غذائي متوازن من أكل البيت السعودي مع بدائل فورية وقائمة مقاضي.",
      },
      {
        title: "تحليل التقدم والنبض rPPG",
        desc: "تقارير ذكية توضّح تطورك في الوزن والقوة واللياقة ومؤشر الجاهزية اليومي.",
      },
      {
        title: "تمارين بالفيديو والمنزل",
        desc: "مكتبة تمارين احترافية بشرح واضح وسهل تناسب البيت أو النادي بدون تعقيد.",
      },
      {
        title: "مرونة الاشتراك والشفافية",
        desc: "دفعة واحدة آمنة عبر مدى و Apple Pay بدون تجديد تلقائي مفاجئ.",
      },
    ],
  },
  howSection: {
    title: "كيف تتحول المزايا إلى خطة يومية؟",
    torsoImage: "/online/yalla-start-lime-torso-ai.jpg",
    steps: [
      { title: "اختر هدفك", desc: "خسارة الوزن، بناء العضلات، أو رفع اللياقة حسب نمط يومك." },
      {
        title: "الذكاء الاصطناعي يحلل بياناتك",
        desc: "يفصّل لك برنامجك التدريبي ووجباتك خلال دقائق بإشراف مختصين.",
      },
      {
        title: "تظهر لك التمارين المناسبة",
        desc: "تبدأ يومك الأول فوراً بجدول واضح وتوجيه صوتي وبصري.",
      },
    ],
  },
  pricing: {
    title: "اختر باقتك",
    subtitle: "دفعة واحدة شاملة ضريبة القيمة المضافة — تفعيل فوري لحسابك بدون أي تجديد تلقائي.",
    popularBadge: "الأكثر طلباً",
    tier1Features: [
      "مكتبة التمارين المنزلية بالفيديو",
      "خطط جاهزة حسب هدفك ومستواك",
      "تحليل أساسي للتقدم والقياسات",
    ],
    tier2Features: [
      "تحليل القوام والتمارين بالكاميرا (33 نقطة) + صوت سعودي",
      "قياس النبض والجاهزية (rPPG) بدون ساعة ذكية",
      "خطة غذائية من مطبخك السعودي + قائمة مقاضي",
      "متابعة ومراجعة مباشرة من المدرب المختص",
    ],
    tier3Features: [
      "جميع مزايا الباقة المتكاملة بالكامل",
      "تحديثات دورية للخطة حسب قراءات الأداء",
      "أولوية في مراجعة مسوحات القوام والاستفسارات",
    ],
  },
  faqs: defaultCopy.qa.map(([question, answer]) => ({ question, answer })),
  bottomCta: {
    titleMale: "جاهز تبدأ؟",
    titleFemale: "جاهزة تبدئين؟",
    subtitle:
      "انضم إلى يلا ستارت الآن وابدأ رحلة تغيير حقيقية نحو جسم أقوى، صحة أفضل، وأسلوب حياة أكثر نشاطاً بإشراف مختصين.",
    ctaMale: "ابدأ رحلتك الآن ←",
    ctaFemale: "ابدئي رحلتك الآن ←",
  },
  seo: {
    metaTitle: "يلا ستارت — Yalla Start | جسمك. هدفك. خطتك. تدريب وتغذية بالذكاء الاصطناعي",
    metaDescription:
      "منصة يلا ستارت السعودية للتدريب الرياضي والتغذية بإشراف مدربين معتمدين للرجال والنساء: تحليل القوام والتمارين بالكاميرا (33 نقطة) محلياً بخصوصية 100%، قياس النبض rPPG، ووجبات من مطبخك السعودي.",
    ogImage: "/online/yalla-start-lime-holo-hero.jpg",
  },
};

export async function readYallaCms(): Promise<YallaCmsConfig> {
  try {
    const row = await getDb().contentDraftEntry.findFirst({
      where: { entryKey: YALLA_CMS_ENTRY_KEY, locale: YALLA_CMS_LOCALE },
      select: { value: true },
    });
    if (!row?.value) return DEFAULT_YALLA_CMS;
    const parsed = yallaCmsSchema.safeParse(row.value);
    return parsed.success ? parsed.data : DEFAULT_YALLA_CMS;
  } catch {
    return DEFAULT_YALLA_CMS;
  }
}

const CMS_SECTIONS = Object.keys(yallaCmsSchema.shape) as (keyof YallaCmsConfig)[];

/** أسماء الأقسام المختلفة بين نسختين، للتدقيق. الاسم وحده بلا محتوى. */
function changedSections(before: YallaCmsConfig, after: YallaCmsConfig): string {
  return CMS_SECTIONS.filter(
    (section) => JSON.stringify(before[section]) !== JSON.stringify(after[section]),
  ).join(", ");
}

interface CmsChange {
  readonly clubId: string;
  readonly staffId: string;
  readonly action: "online_content_saved" | "online_content_reset";
  readonly after: YallaCmsConfig;
  readonly at: Date;
}

/** سطر تدقيق في معاملة الكتابة نفسها وقبلها: هذا المحتوى يُنشر فورًا بلا إصدار يُرجع إليه (ENG-050). */
async function auditCmsChange(tx: CmsTx, change: CmsChange): Promise<void> {
  const row = await tx.contentDraftEntry.findFirst({
    where: { clubId: change.clubId, entryKey: YALLA_CMS_ENTRY_KEY, locale: YALLA_CMS_LOCALE },
    select: { value: true },
  });
  const stored = yallaCmsSchema.safeParse(row?.value);
  const before = stored.success ? stored.data : DEFAULT_YALLA_CMS;
  await tx.auditLog.create({
    data: {
      clubId: change.clubId,
      entityType: "content_draft",
      entityId: change.clubId,
      action: change.action,
      actor: `staff:${change.staffId}`,
      data: { sections: changedSections(before, change.after) },
      createdAt: change.at,
    },
  });
}

export async function saveYallaCms(
  clubId: string,
  staffId: string,
  config: YallaCmsConfig,
): Promise<void> {
  const value = yallaCmsSchema.parse(config);
  const at = new Date();
  const key = { clubId, entryKey: YALLA_CMS_ENTRY_KEY, locale: YALLA_CMS_LOCALE };
  const content = { value, updatedBy: staffId, updatedAt: at };
  await getDb().$transaction(async (tx) => {
    await auditCmsChange(tx, { clubId, staffId, action: "online_content_saved", after: value, at });
    await tx.contentDraftEntry.upsert({
      where: { clubId_entryKey_locale: key },
      create: { ...key, ...content },
      update: content,
    });
  });
}

export async function resetYallaCms(clubId: string, staffId: string): Promise<void> {
  const at = new Date();
  const after = DEFAULT_YALLA_CMS;
  await getDb().$transaction(async (tx) => {
    await auditCmsChange(tx, { clubId, staffId, action: "online_content_reset", after, at });
    await tx.contentDraftEntry.deleteMany({
      where: { clubId, entryKey: YALLA_CMS_ENTRY_KEY, locale: YALLA_CMS_LOCALE },
    });
  });
}
