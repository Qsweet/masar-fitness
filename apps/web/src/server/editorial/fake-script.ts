import type { JsonObject, JsonValue } from "./ports";

/**
 * نص المسار السعيد للنموذج الوهمي (اختبارات فقط): مقال قصير عن عدد أيام التمرين بمرجعين صفحتاهما هنا،
 * ومرجع ثالث مختلق لا صفحة له فيُسقطه فاحص المراجع. ليس محتوى للنشر.
 */
export const WHO_URL = "https://www.who.int/news-room/fact-sheets/detail/physical-activity";
export const NHS_URL =
  "https://www.nhs.uk/live-well/exercise/exercise-guidelines/physical-activity-guidelines-for-adults-aged-19-to-64/";
export const INVENTED_URL = "https://www.cdc.gov/physical-activity-basics/invented-page.html";

export const WHO_EXCERPT =
  "Adults should do at least 150–300 minutes of moderate-intensity aerobic physical activity";
export const NHS_EXCERPT =
  "do strengthening activities that work all the major muscle groups on at least 2 days a week";

export const FAKE_PAGES: Readonly<Record<string, string>> = {
  [WHO_URL]: `<html><head><title>Physical activity</title><script>var x = "${"noise"}";</script></head><body><h1>Physical activity</h1><p>WHO recommends that:</p><ul><li>${WHO_EXCERPT.replace("–", "&ndash;")}, throughout the week.</li></ul></body></html>`,
  [NHS_URL]: `<html><body><main><h1>Physical activity guidelines for adults aged 19 to 64</h1><p>Adults should   ${NHS_EXCERPT}.</p></main></body></html>`,
};

export const FAKE_PLAN: JsonObject = {
  verdict: "new",
  duplicateOf: null,
  slug: "How many days to train per week",
  mainQuestion: "كم مرة أتمرن في الأسبوع؟",
  subQuestions: ["كم يومًا أتمرن؟", "هل أحتاج تمارين القوة كل يوم؟", "من أين أبدأ؟"],
  audience: "مبتدئ يريد جدولًا أسبوعيًا واقعيًا.",
  internalLinks: ["/programs/personal-training", "/memberships"],
};

export const FAKE_RESEARCH: JsonObject = {
  references: [
    {
      url: WHO_URL,
      title: "Physical activity",
      publisherEn: "World Health Organization",
      publisherAr: "منظمة الصحة العالمية",
      year: 2024,
      lang: "en",
      excerpt: WHO_EXCERPT,
      claim: "البالغ يحتاج 150 إلى 300 دقيقة من النشاط الهوائي المعتدل أسبوعيًا.",
    },
    {
      url: NHS_URL,
      title: "Physical activity guidelines for adults aged 19 to 64",
      publisherEn: "NHS",
      publisherAr: "هيئة الخدمات الصحية البريطانية",
      year: 2024,
      lang: "en",
      excerpt: NHS_EXCERPT,
      claim: "تمارين تقوية العضلات الكبرى يومين في الأسبوع على الأقل.",
    },
    {
      url: INVENTED_URL,
      title: "Train every day",
      publisherEn: "CDC",
      publisherAr: "مراكز مكافحة الأمراض",
      year: 2025,
      lang: "en",
      excerpt: "Adults who train seven days a week double their metabolism within one month",
      claim: "التمرين اليومي يضاعف الأيض في شهر.",
    },
  ],
};

const paragraph = (text: string) => ({ type: "paragraph", text });

export const FAKE_ARTICLE: JsonObject = {
  ar: {
    title: "كم مرة أتمرن في الأسبوع؟",
    metaTitle: "كم مرة أتمرن في الأسبوع؟ جدول واقعي للمبتدئ",
    description: "كم يومًا تحتاج للتمرين أسبوعيًا، وكيف توزع النشاط الهوائي وتمارين القوة على أيامك.",
    summary:
      "يحتاج البالغ إلى 150 دقيقة على الأقل من النشاط الهوائي المعتدل في الأسبوع [1]. ويضيف تمارين القوة يومين أو أكثر [2].",
    keyTakeaways: [
      "150 دقيقة أسبوعيًا من النشاط المعتدل حد أدنى للبالغين.",
      "تمارين القوة يومين في الأسبوع على الأقل.",
      "ابدأ بثلاثة أيام وزد المدة بالتدريج.",
    ],
    sections: [
      {
        id: "how-many-days",
        heading: "كم يومًا أتمرن في الأسبوع؟",
        blocks: [
          paragraph(
            "وزّع 150 دقيقة من النشاط المعتدل على ثلاثة أيام أو خمسة بحسب وقتك [1]. وإن كنت تبدأ الآن فثلاثة أيام بداية واقعية.",
          ),
        ],
      },
      {
        id: "strength",
        heading: "هل أحتاج تمارين القوة كل يوم؟",
        blocks: [
          paragraph(
            "لا، يكفي يومان أو أكثر لتمارين تقوية العضلات الكبرى [2]. ولخطة مرتبة اطلع على [التدريب الشخصي](/programs/personal-training).",
          ),
          { type: "list", items: ["الساقان والظهر.", "الصدر والكتفان.", "عضلات البطن."] },
        ],
      },
      {
        id: "start",
        heading: "من أين أبدأ؟",
        blocks: [
          { type: "steps", items: ["اختر ثلاثة أيام ثابتة.", "ابدأ بثلاثين دقيقة.", "زد عشر دقائق كل أسبوعين."] },
          { type: "recommendation" },
        ],
      },
    ],
  },
  en: null,
};

/** محرر السيو الوهمي: يضيف قسم الأسئلة الشائعة إلى المقال الذي وصله. */
export function FAKE_FAQ(article: JsonValue): JsonValue {
  if (article === null || typeof article !== "object" || Array.isArray(article)) {
    return article;
  }
  const ar = article.ar;
  if (ar === null || typeof ar !== "object" || Array.isArray(ar) || !Array.isArray(ar.sections)) {
    return article;
  }
  const faq = {
    id: "faq",
    heading: "أسئلة شائعة",
    blocks: [
      { type: "faq", question: "هل يكفي يومان في الأسبوع؟", answer: "يكفيان للقوة إن أضفت نشاطًا هوائيًا في أيام أخرى." },
      { type: "faq", question: "هل أتمرن وأنا متعب؟", answer: "خفف الشدة أو استرح يومًا ثم عد إلى جدولك." },
    ],
  };
  return { ...article, ar: { ...ar, sections: [...ar.sections, faq] } };
}
