import type { FemaleStage, OnlineGender } from "./profile";

/** ما يصفه الرد: تمرين أو طعام. الرد بلا نطاق إرشاد عام. */
export type ConciergeScope = "training" | "food";

export interface ConciergeRequest {
  readonly question: string;
  readonly gender?: OnlineGender | undefined;
  readonly femaleStage?: FemaleStage | undefined;
  /** اجتاز المشترك بوابة السلامة البدنية؟ بلاها لا نقترح تمرينًا ولا بديلًا. */
  readonly trainingCleared: boolean;
  /** لا حساسية ولا عدم تحمّل ولا صنف مجهول؟ بلاها لا نسمّي طعامًا. */
  readonly foodCleared: boolean;
}

export interface ConciergeAnswer {
  readonly matched: true;
  readonly topicId: string;
  readonly specialistAr: string;
  readonly titleAr: string;
  readonly answerAr: string;
  readonly stepsAr: readonly string[];
  readonly actionHref?: string | undefined;
  readonly actionLabelAr?: string | undefined;
}

export interface ConciergeMiss {
  readonly matched: false;
  /** وجدنا موضوعًا وحجبناه لأن إجابات السلامة لا تسمح به. */
  readonly withheld?: ConciergeScope | undefined;
}

export type ConciergeResult = ConciergeAnswer | ConciergeMiss;

interface KnowledgeEntry {
  /** خطوات تفترض تمرينًا أو كاميرا: تُحذف لمن لم يجتز بوابة السلامة (القرار 142). */
  readonly trainingStepsAr?: readonly string[];
  /** خطوات تذكر هدفًا غذائيًا أيضًا: من طعامه غير مجتاز لا يرى الهدف أصلًا (القرار 145). */
  readonly trainingAndFoodStepsAr?: readonly string[];
  readonly id: string;
  readonly scope?: ConciergeScope;
  readonly specialistAr: string;
  readonly titleAr: string;
  readonly keywords: readonly string[];
  readonly answerAr: string;
  readonly stepsAr: readonly string[];
  readonly actionHref?: string;
  readonly actionLabelAr?: string;
}

/** القرار 142: الحمل وما بعد الولادة يوقفان التمرين. لا إرشاد شدة ولا تمارين بديلة في أي رد. */
const MATERNAL_STOP_AR =
  "عند تسجيل الحمل أو ما بعد الولادة والرضاعة تتوقف التمارين في يلا ستارت، ولا نستبدلها آليًا. استشيري طبيبتك.";

const KNOWLEDGE_BASE: readonly KnowledgeEntry[] = [
  {
    id: "pain_safety",
    scope: "training",
    specialistAr: "وكيل السلامة والبيوميكانيك",
    titleAr: "إرشاد فوري عند الشعور بألم أثناء التمرين",
    keywords: [
      "ألم",
      "الم",
      "وجع",
      "إصابة",
      "اصابة",
      "ركبة",
      "ركبتي",
      "ظهر",
      "ظهري",
      "كتف",
      "كتفي",
      "مفصل",
    ],
    answerAr:
      "الألم الحاد أو الوخز في المفصل إشارة للتوقف الفوري عن الحركة المسببة له — نُفرّق بين الشد العضلي الطبيعي وألم المفصل.",
    stepsAr: [
      "أوقف التمرين المسبب للألم فوراً وانتقل لحركة بديلة خفيفة بدون تحميل على المفصل.",
      "استخدم «محلل الأداء الذكي» للتأكد من زاوية الركبة واستقامة الجذع قبل العودة للحركة.",
      "إذا استمر الألم أكثر من 48 ساعة، استشر مختصاً طبياً وأرسل تفاصيلك للمدرب بالأسفل.",
    ],
    actionHref: "/online/scan",
    actionLabelAr: "فحص التقنية والزوايا بالكاميرا",
  },
  {
    id: "exercise_swap",
    scope: "training",
    specialistAr: "وكيل التكيّف والتدريب المنزلي",
    titleAr: "بدائل التمارين والأجهزة غير المتوفرة",
    keywords: ["بديل", "جهاز", "أجهزة", "اجهزة", "دمبل", "بار", "تمرين", "البيت", "منزل", "نادي"],
    answerAr:
      "كل تمرين في يلا ستارت مصمّم ليعمل بوزن الجسم في البيت بدون أي أجهزة، مع الحفاظ على نفس التحفيز العضلي.",
    stepsAr: [
      "استبدل الضغط العادي بـ «ضغط مائل على طاولة أو حائط» أو «ضغط على الركبتين» عند الحاجة.",
      "استبدل السكوات بـ «سكوات على كرسي» أو «جسر الأرداف (Glute Bridge)» لتقوية الأرجل بأمان.",
      "عزّز الصعوبة بدون أوزان عبر إبطاء النزول إلى 3 ثوانٍ (إيقاع 3-1-1) وثانية ثبات بالأسفل.",
    ],
    actionHref: "/online/workout",
    actionLabelAr: "العودة لشاشة التمرين",
  },
  {
    id: "meal_nutrition",
    scope: "food",
    specialistAr: "وكيل التغذية والمطبخ السعودي",
    titleAr: "بدائل الوجبات والجوع وتنظيم البروتين",
    keywords: [
      "وجبة",
      "وجبات",
      "أكل",
      "اكل",
      "غذاء",
      "بروتين",
      "جوع",
      "جوعان",
      "سعرات",
      "مقاضي",
      "بدائل",
      "فطور",
      "غداء",
      "عشاء",
    ],
    answerAr:
      "يمكنك تبديل أي وجبة بمكافئها من المطبخ السعودي مع الحفاظ على هدف البروتين اليومي لتجنب الجوع والحفاظ على الكتلة العضلية.",
    stepsAr: [
      "ابدأ كل وجبة بمصدر البروتين أولاً (بيض، دجاج مشوي، تونة، زبادي يوناني، أو عدس وحمص).",
      "استخدم زر «عرض بدائل الوجبات» في الأعلى لتحديث قائمتك وقائمة المقاضي تلقائياً.",
      "اشرب كوب ماء قبل الوجبة بـ 15 دقيقة وتأكد من إتمام هدف الماء اليومي.",
    ],
    actionHref: "/online/plan?alternate=1",
    actionLabelAr: "عرض بدائل الوجبات الآن",
  },
  {
    id: "weight_plateau",
    specialistAr: "وكيل التوأم الرقمي وتحليل التقدم",
    titleAr: "ثبات الوزن وتذبذب الميزان اليومي",
    keywords: ["وزن", "وزني", "ثبات", "ثابت", "ميزان", "نزول", "ما نزل", "دهون", "نتيجة", "نتائج"],
    answerAr:
      "تذبذب الوزن بين 0.5 إلى 1.5 كجم خلال الأسبوع طبيعي تماماً بسبب احتباس السوائل والأملاح والنوم، والمقياس الحقيقي هو متوسط 14 يوماً وتناسق القوام.",
    stepsAr: ["قِس وزنك صباحاً بعد الاستيقاظ مرة إلى مرتين أسبوعياً وسجّله في صفحة «تقدمي»."],
    trainingStepsAr: [
      "أعد «تقييم الجسم والقوام» في اليوم 21 لمقارنة التناسق وليس الرقم على الميزان فقط.",
    ],
    trainingAndFoodStepsAr: ["تأكد من نوم 7 ساعات وإتمام هدف البروتين والماء لرفع معدل الحرق."],
    actionHref: "/online/week",
    actionLabelAr: "مراجعة منحنى تقدمي",
  },
  {
    id: "pregnancy_maternal",
    scope: "training",
    specialistAr: "وكيل العناية بالأمومة واللياقة النسائية",
    titleAr: "الحمل وما بعد الولادة والرضاعة",
    keywords: ["حامل", "حمل", "نفاس", "رضاعة", "ولادة", "مرضع", "دورة"],
    answerAr: MATERNAL_STOP_AR,
    stepsAr: [
      "حدّثي إجابة سؤال الحمل في أسئلة السلامة إن تغيّر وضعك.",
      "احرصي على موافقة طبيبتك المتابعة قبل البدء بأي برنامج رياضي جديد.",
    ],
    actionHref: "/online/survey/finish?from=review",
    actionLabelAr: "تحديث إجابات السلامة",
  },
  {
    id: "schedule_fasting",
    scope: "training",
    specialistAr: "وكيل الالتزام والجدولة الذكية",
    titleAr: "تنظيم وقت التمرين في الأيام المزدحمة أو الصيام",
    keywords: ["وقت", "مشغول", "صيام", "رمضان", "جدول", "توقيت", "سفر", "تذكير", "كسل", "تعب"],
    answerAr:
      "الاستمرارية تتفوق على المثالية — حتى جلسة سريعة مدتها 15–18 دقيقة تحافظ على سلسلتك ومعدل حرقك.",
    stepsAr: [
      "في أيام الصيام: أفضل وقت هو قبل الإفطار بـ 45 دقيقة لتمارين خفيفة، أو بعد الإفطار بساعتين لتمارين القوة.",
      "إذا فاتك يوم، لا تضاعف التمرين في اليوم التالي — أكمل جلستك التالية بهدوء.",
      "فعّل «وقت التذكير المفضل» في حسابي لترسيخ العادة يومياً.",
    ],
    actionHref: "/online/account",
    actionLabelAr: "ضبط وقت التذكير",
  },
  {
    id: "camera_privacy",
    specialistAr: "وكيل الرؤية البيوميكانيكية والخصوصية",
    titleAr: "كيف يعمل التقييم بالكاميرا وحماية خصوصيتك",
    keywords: ["كاميرا", "فيديو", "تصوير", "خصوصية", "صور", "قوام", "تقييم", "مسح", "سكان"],
    answerAr:
      "التحليل بالكاميرا (33 نقطة مفصلية) يتم 100% محلياً داخل متصفح جهازك — لا يُرفع أو يُحفظ أي فيديو أو صورة على أي سيرفر إطلاقاً.",
    stepsAr: [
      "ثبّت الجوال أو اللابتوب على بُعد 2–3 أمتار بإضاءة أمامية واضحة ليظهر جسمك بالكامل.",
      "اتبع التوجيه الصوتي الحي للقطة الأمامية ثم الجانبية (90°) لحفظ خط الأساس.",
      "يمكنك التبديل بين الكاميرا الأمامية والخلفية أو أي كاميرا USB متصلة بضغطة واحدة.",
    ],
    actionHref: "/online/scan",
    actionLabelAr: "فتح محلل القوام والأداء",
  },
];

function normalizeArabic(text: string): string {
  return text
    .toLowerCase()
    .replace(/[أإآ]/gu, "ا")
    .replace(/ة/gu, "ه")
    .replace(/ى/gu, "ي")
    .replace(/[\u064b-\u065f]/gu, "");
}

function scoreEntry(normalizedQuestion: string, entry: KnowledgeEntry): number {
  let score = 0;
  for (const kw of entry.keywords) {
    if (normalizedQuestion.includes(normalizeArabic(kw))) {
      score += 1;
    }
  }
  return score;
}

const MIN_QUERY_LEN = 3;

function isWithheld(scope: ConciergeScope | undefined, req: ConciergeRequest): boolean {
  return (scope === "training" && !req.trainingCleared) || (scope === "food" && !req.foodCleared);
}

function visibleSteps(entry: KnowledgeEntry, req: ConciergeRequest): readonly string[] {
  if (!req.trainingCleared) return entry.stepsAr;
  const foodSteps = req.foodCleared ? (entry.trainingAndFoodStepsAr ?? []) : [];
  return [...entry.stepsAr, ...(entry.trainingStepsAr ?? []), ...foodSteps];
}

export function resolveConciergeAnswer(req: ConciergeRequest): ConciergeResult {
  const cleaned = req.question.trim();
  if (cleaned.length < MIN_QUERY_LEN) return { matched: false };

  const norm = normalizeArabic(cleaned);
  let bestEntry: KnowledgeEntry | null = null;
  let bestScore = 0;

  for (const entry of KNOWLEDGE_BASE) {
    const score = scoreEntry(norm, entry);
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  if (!bestEntry || bestScore === 0) return { matched: false };
  if (isWithheld(bestEntry.scope, req)) return { matched: false, withheld: bestEntry.scope };

  const maternalNote =
    (req.femaleStage ?? "standard") !== "standard" && bestEntry.id !== "pregnancy_maternal"
      ? ` ${MATERNAL_STOP_AR}`
      : "";

  return {
    matched: true,
    topicId: bestEntry.id,
    specialistAr: bestEntry.specialistAr,
    titleAr: bestEntry.titleAr,
    answerAr: `${bestEntry.answerAr}${maternalNote}`,
    stepsAr: visibleSteps(bestEntry, req),
    actionHref: bestEntry.actionHref,
    actionLabelAr: bestEntry.actionLabelAr,
  };
}
