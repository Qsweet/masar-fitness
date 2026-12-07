import type { LabGoalId } from "./yalla-start-lab-data";

export interface SimGoal {
  readonly id: LabGoalId;
  readonly label: string;
  readonly kcalPerKg: number;
  readonly proteinPerKg: number;
  readonly sessionMinutes: number;
  readonly mealSample: string;
  readonly focusSummary: string;
  readonly primaryDot: { readonly top: string; readonly left: string };
  readonly secondaryDot: { readonly top: string; readonly left: string };
}

export interface SimCheckpoint {
  readonly index: number;
  readonly day: number;
  readonly shortLabel: string;
  readonly stageTitle: string;
  readonly metricText: string;
  readonly deltaText: string;
  readonly realFeel: string;
  readonly energyPct: number;
  readonly recoveryPct: number;
  readonly musclePct: number;
  readonly x: number;
  readonly y: number;
}

export interface SimProjection {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterLiters: string;
  readonly headline: string;
  readonly badge: string;
  readonly checkpoints: readonly SimCheckpoint[];
  readonly pathD: string;
  readonly areaD: string;
}

interface StageSpec {
  readonly index: number;
  readonly day: number;
  readonly shortLabel: string;
  readonly stageTitle: string;
  readonly ratio: number;
  readonly energyPct: number;
  readonly recoveryPct: number;
  readonly musclePct: number;
  readonly x: number;
  readonly downY: number;
  readonly upY: number;
  readonly strengthPct: number;
  readonly recoveryScore: number;
}

/** مواصفات المحطات الأربع بترتيب RTL حقيقي (اليوم 1 يمينًا ← اليوم 42 يسارًا). */
const STAGE_SPECS: readonly StageSpec[] = [
  {
    index: 0,
    day: 1,
    shortLabel: "اليوم 1",
    stageTitle: "نقطة الانطلاق وضبط المعايير",
    ratio: 0,
    energyPct: 58,
    recoveryPct: 62,
    musclePct: 44,
    x: 336,
    downY: 24,
    upY: 74,
    strengthPct: 0,
    recoveryScore: 62,
  },
  {
    index: 1,
    day: 14,
    shortLabel: "الأسبوع 2",
    stageTitle: "التكيّف وتصفية السوائل",
    ratio: 0.28,
    energyPct: 76,
    recoveryPct: 79,
    musclePct: 68,
    x: 236,
    downY: 38,
    upY: 58,
    strengthPct: 8,
    recoveryScore: 76,
  },
  {
    index: 2,
    day: 28,
    shortLabel: "الأسبوع 4",
    stageTitle: "ثبات الإيقاع والنتائج المرئية",
    ratio: 0.65,
    energyPct: 89,
    recoveryPct: 88,
    musclePct: 84,
    x: 132,
    downY: 58,
    upY: 38,
    strengthPct: 16,
    recoveryScore: 88,
  },
  {
    index: 3,
    day: 42,
    shortLabel: "اليوم 42",
    stageTitle: "ذروة التحوّل خلال 42 يومًا",
    ratio: 1,
    energyPct: 96,
    recoveryPct: 95,
    musclePct: 97,
    x: 28,
    downY: 74,
    upY: 22,
    strengthPct: 24,
    recoveryScore: 96,
  },
];

export const SIM_GOAL_MAP: Readonly<Record<LabGoalId, SimGoal>> = {
  fat_loss: {
    id: "fat_loss",
    label: "حرق الدهون",
    kcalPerKg: 23,
    proteinPerKg: 1.9,
    sessionMinutes: 22,
    mealSample: "صدر دجاج مشوي مع رز بسمتي وسلطة (48 جم بروتين · 15 دقيقة)",
    focusSummary: "تركيز: الجذع والأرجل لرفع الحرق",
    primaryDot: { top: "41%", left: "50%" },
    secondaryDot: { top: "58%", left: "44%" },
  },
  muscle: {
    id: "muscle",
    label: "بناء العضل",
    kcalPerKg: 31,
    proteinPerKg: 2.1,
    sessionMinutes: 30,
    mealSample: "لحم مشوي أو سلمون مع بطاطس وخضار (54 جم بروتين · 20 دقيقة)",
    focusSummary: "تركيز: الصدر والكتف والفخذ",
    primaryDot: { top: "28%", left: "50%" },
    secondaryDot: { top: "38%", left: "34%" },
  },
  strength: {
    id: "strength",
    label: "القوة واللياقة",
    kcalPerKg: 27,
    proteinPerKg: 1.8,
    sessionMinutes: 26,
    mealSample: "شوفان بالتمر واللبن وبيض مسلوق (38 جم بروتين · 10 دقائق)",
    focusSummary: "تركيز: كامل الجسم والتوازن",
    primaryDot: { top: "58%", left: "44%" },
    secondaryDot: { top: "28%", left: "50%" },
  },
  recovery: {
    id: "recovery",
    label: "الاستشفاء والمرونة",
    kcalPerKg: 26,
    proteinPerKg: 1.6,
    sessionMinutes: 18,
    mealSample: "شوربة عدس مع دجاج وتمر ولبن (36 جم بروتين · 15 دقيقة)",
    focusSummary: "تركيز: المفاصل وأسفل الظهر",
    primaryDot: { top: "41%", left: "50%" },
    secondaryDot: { top: "79%", left: "56%" },
  },
};

export const SIM_GOAL_IDS: readonly LabGoalId[] = ["fat_loss", "muscle", "strength", "recovery"];
export const DEFAULT_WEIGHT_KG = 82;
export const MIN_WEIGHT_KG = 50;
export const MAX_WEIGHT_KG = 130;
const DAYS_THREE = 3;
const DAYS_FOUR = 4;
const DAYS_FIVE = 5;
export const DAY_CHOICES = [DAYS_THREE, DAYS_FOUR, DAYS_FIVE] as const;
export const DEFAULT_DAYS = DAYS_FOUR;

const WATER_ML_PER_KG = 35;
const ML_PER_LITER = 1000;
const KCAL_DAY_BONUS = 60;
const FAT_LOSS_FACTOR = 0.011;
const MUSCLE_GAIN_FACTOR = 0.004;
const ROUND_STEP = 10;
const BASE_STRENGTH_SCORE = 100;
const BASE_RECOVERY_SCORE = 62;

const GOAL_REAL_FEELS: Readonly<Record<LabGoalId, readonly [string, string, string, string]>> = {
  fat_loss: [
    "خطة التمرين والوجبات محسوبة لوزنك بدقة — أول جلسة خلال 22 دقيقة بدون أي أجهزة.",
    "اختفاء الانتفاخ الصباحي، تحسّن واضح في النوم، وبداية ارتخاء مقاس القميص حول الخصر.",
    "تغيّر ملموس بمقاس الخصر، طاقة ثابتة بعد الظهر بلا قهوة إضافية، والتزام تلقائي بلا حرمان.",
    "نتيجة واضحة أمام المرآة مع حفاظ كامل على الكتلة العضلية ولياقة يومية أعلى.",
  ],
  muscle: [
    "جدول المقاومة وتوزيع البروتين جاهزان لوزنك — حمل تدريبي مضبوط دون إجهاد مفرط.",
    "ضخ دم أعلى أثناء التمرين، تحسّن سرعة الاستشفاء بين الجلسات، وثبات أوزان الأداء.",
    "امتلاء عضلي ملحوظ في الكتف والصدر، وزيادة فعلية في التكرارات بجهد متوازن.",
    "بناء كتلة عضلية صافية مع تحسّن واضح في القوام وثبات القوة الأساسية.",
  ],
  strength: [
    "اختبار مستوى الأداء الأول وتحديد إيقاع الجلسات بما يناسب وقتك الأسبوعي.",
    "ارتفاع قدرة التحمّل في الجولات المتتالية مع انخفاض ملحوظ في التعب بعد التمرين.",
    "قفزة واضحة في القوة الوظيفية وسرعة الحركة وثبات التنفّس تحت الضغط.",
    "ذروة الأداء البدني بنسبة +24% مع جاهزية عالية وثبات كامل في الروتين.",
  ],
  recovery: [
    "فك التيبّس الصباحي وتفعيل المفاصل الأساسية بجلسة مرونة قصيرة مدتها 18 دقيقة.",
    "تراجع شدّ أسفل الظهر والرقبة وتحسّن عمق النوم والاستيقاظ بنشاط أخف.",
    "مدى حركي أوسع في الورك والكتف وتوازن عضلي يقلل إجهاد الجلوس الطويل.",
    "جسم مرن وخفيف بدون آلام تيبّس يومية وجاهزية تعافٍ عالية مستمرة.",
  ],
};

function formatStageMetric(
  goalId: LabGoalId,
  spec: StageSpec,
  weightKg: number,
  drop: number,
  gain: number,
): { readonly metricText: string; readonly deltaText: string } {
  if (goalId === "fat_loss") {
    const stepDrop = Number((drop * spec.ratio).toFixed(1));
    const cur = Number((weightKg - stepDrop).toFixed(1));
    return {
      metricText: `${String(cur)} كجم`,
      deltaText: spec.index === 0 ? "وزن البداية" : `-${String(stepDrop)} كجم دهون`,
    };
  }
  if (goalId === "muscle") {
    const stepGain = Number((gain * spec.ratio).toFixed(1));
    const cur = Number((weightKg + stepGain).toFixed(1));
    return {
      metricText: `${String(cur)} كجم`,
      deltaText: spec.index === 0 ? "وزن البداية" : `+${String(stepGain)} كجم عضل`,
    };
  }
  if (goalId === "strength") {
    return {
      metricText: `${String(BASE_STRENGTH_SCORE + spec.strengthPct)} نقطة`,
      deltaText: spec.index === 0 ? "المستوى الأساسي" : `+${String(spec.strengthPct)}% قوة وأداء`,
    };
  }
  const diff = spec.recoveryScore - BASE_RECOVERY_SCORE;
  return {
    metricText: `${String(spec.recoveryScore)}% جاهزية`,
    deltaText: spec.index === 0 ? "حالة البداية" : `+${String(diff)}% تحسّن`,
  };
}

function buildHeadlineAndBadge(
  goalId: LabGoalId,
  weightKg: number,
  days: number,
  drop: number,
  gain: number,
  endMetric: string,
): { readonly headline: string; readonly badge: string } {
  if (goalId === "fat_loss") {
    return {
      headline: `من ${String(weightKg)} كجم إلى ${endMetric} خلال 42 يومًا`,
      badge: `-${String(drop)} كجم دهون متوقعة`,
    };
  }
  if (goalId === "muscle") {
    return {
      headline: `بناء +${String(gain)} كجم كتلة عضلية صافية خلال 42 يومًا`,
      badge: `الوزن المستهدف: ${endMetric}`,
    };
  }
  return {
    headline:
      goalId === "strength"
        ? "رفع القوة والأداء بنسبة +24% خلال 42 يومًا"
        : "تحسّن المرونة وجودة النوم والتعافي خلال 42 يومًا",
    badge: `${String(days)} جلسات/أسبوع`,
  };
}

export function computeSimProjection(goal: SimGoal, weightKg: number, days: number): SimProjection {
  const calories =
    Math.round((weightKg * goal.kcalPerKg + (days - DEFAULT_DAYS) * KCAL_DAY_BONUS) / ROUND_STEP) *
    ROUND_STEP;
  const proteinGrams = Math.round(weightKg * goal.proteinPerKg);
  const waterLiters = ((weightKg * WATER_ML_PER_KG) / ML_PER_LITER).toFixed(1);
  const drop = Number((weightKg * FAT_LOSS_FACTOR * days).toFixed(1));
  const gain = Number((weightKg * MUSCLE_GAIN_FACTOR * days).toFixed(1));
  const feels = GOAL_REAL_FEELS[goal.id];

  const checkpoints: readonly SimCheckpoint[] = STAGE_SPECS.map((spec) => {
    const { metricText, deltaText } = formatStageMetric(goal.id, spec, weightKg, drop, gain);
    return {
      index: spec.index,
      day: spec.day,
      shortLabel: spec.shortLabel,
      stageTitle: spec.stageTitle,
      metricText,
      deltaText,
      realFeel: feels[spec.index] ?? "",
      energyPct: spec.energyPct,
      recoveryPct: spec.recoveryPct,
      musclePct: spec.musclePct,
      x: spec.x,
      y: goal.id === "fat_loss" ? spec.downY : spec.upY,
    };
  });

  const endMetric = checkpoints[checkpoints.length - 1]?.metricText ?? "";
  const { headline, badge } = buildHeadlineAndBadge(goal.id, weightKg, days, drop, gain, endMetric);
  const pathD =
    goal.id === "fat_loss"
      ? "M 336 24 C 284 28, 258 34, 236 38 C 192 46, 166 52, 132 58 C 90 66, 58 71, 28 74"
      : "M 336 74 C 284 68, 258 62, 236 58 C 192 48, 166 43, 132 38 C 90 30, 58 25, 28 22";
  const areaD = `${pathD} L 28 92 L 336 92 Z`;

  return { calories, proteinGrams, waterLiters, headline, badge, checkpoints, pathD, areaD };
}
