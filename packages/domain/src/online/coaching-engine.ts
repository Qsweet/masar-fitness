import type { DigitalTwinMetrics } from "./digital-twin";

export type DayMode = "overload" | "technique" | "deload";

export interface JourneyStep {
  readonly id: "readiness" | "workout" | "nutrition" | "progress";
  readonly stepNumber: number;
  readonly status: "done" | "active" | "upcoming";
  readonly href: string;
}

export interface CoachingBrief {
  readonly mode: DayMode;
  readonly targetRpe: string;
  readonly volumeNote: string;
  readonly steps: readonly JourneyStep[];
  readonly completionPercent: number;
}

export interface SessionPhase {
  readonly num: number;
  readonly title: string;
  readonly hint: string;
  readonly pose: "stand" | "squat" | "rise";
}

export interface SessionBiomechanics {
  readonly primaryMuscles: string;
  readonly secondaryMuscles: string;
  readonly prescription: string;
  readonly defaultRestSeconds: number;
  readonly cues: readonly [string, string, string];
  readonly phases: readonly [SessionPhase, SessionPhase, SessionPhase];
}

const FULL_PERCENT = 100;
const REST_FOUNDATIONS = 60;
const REST_BALANCE = 45;
const REST_MOBILITY = 30;
const STEP_ONE = 1;
const STEP_TWO = 2;
const STEP_THREE = 3;
const STEP_FOUR = 4;

const DEFAULT_BIOMECHANICS: SessionBiomechanics = {
  primaryMuscles: "الفخذ الأمامي • الأرداف",
  secondaryMuscles: "الفخذ الخلفي • عضلات الجذع",
  prescription: "3 جولات × 10–12 تكرارًا",
  defaultRestSeconds: REST_FOUNDATIONS,
  cues: [
    "القدمان بعرض الكتفين مع توزيع الوزن بالتساوي",
    "ادفع الورك للخلف وانزل بتحكم لمدة 3 ثوانٍ",
    "حافظ على استقامة الظهر وشدّ الجذع عند الصعود",
  ],
  phases: [
    { num: STEP_ONE, title: "البداية", hint: "الوقوف باستقامة وشد الجذع", pose: "stand" },
    {
      num: STEP_TWO,
      title: "النزول بتحكم",
      hint: "3 ثوانٍ للأسفل مع ثبات الركبتين",
      pose: "squat",
    },
    { num: STEP_THREE, title: "العودة للوقوف", hint: "الدفع بقوة من منتصف القدم", pose: "rise" },
  ],
};

const BIOMECHANICS_MAP: Record<string, SessionBiomechanics> = {
  foundations: DEFAULT_BIOMECHANICS,
  balance: {
    primaryMuscles: "عضلات الجذع العميقة • الكاحل",
    secondaryMuscles: "الأرداف الجانبية • عضلات الظهر",
    prescription: "3 جولات × 30–45 ثانية لكل جهة",
    defaultRestSeconds: REST_BALANCE,
    cues: [
      "ثبّت النظر على نقطة أمامك للحفاظ على التوازن",
      "فعّل عضلات البطن والأرداف دون قفل الركبة",
      "تنفّس بانتظام وبدّل الجهة بهدوء وثبات",
    ],
    phases: [
      {
        num: STEP_ONE,
        title: "التمركز",
        hint: "توزيع الوزن على كامل القدم الداعمة",
        pose: "stand",
      },
      { num: STEP_TWO, title: "الثبات النشط", hint: "رفع القدم الأخرى بتحكم وهدوء", pose: "squat" },
      {
        num: STEP_THREE,
        title: "التبديل المتوازن",
        hint: "العودة ببطء وتبديل الجهة بدقة",
        pose: "rise",
      },
    ],
  },
  mobility: {
    primaryMuscles: "مفاصل الكتفين • الورك والكاحل",
    secondaryMuscles: "العمود الفقري الصدري • التنفس العميق",
    prescription: "جولتان × 45–60 ثانية بهدوء",
    defaultRestSeconds: REST_MOBILITY,
    cues: [
      "تحرّك ضمن مدى حركة مريح دون أي ألم حاد",
      "زامن كل حركة مع شهيق عميق وزفير بطيء",
      "ركّز على سلاسة المفصل وتخفيف التوتر العضلي",
    ],
    phases: [
      { num: STEP_ONE, title: "التهيئة", hint: "إرخاء الكتفين وأخذ نفس عميق", pose: "stand" },
      { num: STEP_TWO, title: "المدى الحركي", hint: "فتح المفاصل ببطء وانسيابية", pose: "squat" },
      {
        num: STEP_THREE,
        title: "الاسترخاء",
        hint: "زفير هادئ لتسريع الاستشفاء العصبي",
        pose: "rise",
      },
    ],
  },
};

export function getSessionBiomechanics(sessionKey: string): SessionBiomechanics {
  return BIOMECHANICS_MAP[sessionKey] ?? DEFAULT_BIOMECHANICS;
}

function resolveDayMode(
  metrics: DigitalTwinMetrics,
  hasReadiness: boolean,
): {
  readonly mode: DayMode;
  readonly targetRpe: string;
  readonly volumeNote: string;
} {
  if (metrics.recoveryBand === "caution" || metrics.acuteBand === "high") {
    return {
      mode: "deload",
      targetRpe: "RPE 5–6",
      volumeNote: "خفّض الحجم إلى جولتين وركّز على جودة التنفس والإطالة لتسريع الاستشفاء.",
    };
  }
  if (!hasReadiness) {
    return {
      mode: "technique",
      targetRpe: "RPE 6–7",
      volumeNote:
        "سجّل فحص الجاهزية الصباحي (10 ثوانٍ) ليضبط التوأم الرقمي شدة تمرينك وحملك بدقة اليوم.",
    };
  }
  if (metrics.recoveryBand === "ready") {
    return {
      mode: "overload",
      targetRpe: "RPE 7–8",
      volumeNote: "جاهزيتك عالية اليوم — استهدف زيادة تكرارين أو رفع الوزن بنسبة 2.5% بإتقان.",
    };
  }
  return {
    mode: "technique",
    targetRpe: "RPE 6–7",
    volumeNote: "التزم بالوصفة الكاملة بإيقاع 3-1-1 لضمان بناء قوة متينة دون إجهاد مفرط.",
  };
}

export interface CoachingBriefInput {
  readonly metrics: DigitalTwinMetrics;
  readonly hasSurvey: boolean;
  readonly hasReadiness: boolean;
  readonly hasLoggedWorkoutToday: boolean;
  readonly hasHydrationToday: boolean;
  readonly completedSessions: number;
  readonly totalSessions: number;
}

function stepState(done: boolean, readyToStart: boolean): JourneyStep["status"] {
  if (done) return "done";
  return readyToStart ? "active" : "upcoming";
}

/**
 * يبني التوجيه الرياضي اليومي وتسلسل خطوات المشترك الأربع (بمعايير علوم التدريب الرياضي).
 */
export function buildDailyCoachingBrief(input: CoachingBriefInput): CoachingBrief {
  const prescription = resolveDayMode(input.metrics, input.hasReadiness);
  const readinessDone = input.hasSurvey && input.hasReadiness;
  const allSessionsDone = input.totalSessions > 0 && input.completedSessions >= input.totalSessions;
  const steps: readonly JourneyStep[] = [
    {
      id: "readiness",
      stepNumber: STEP_ONE,
      status: stepState(readinessDone, true),
      href: input.hasSurvey ? "/online/today#readiness-check" : "/online/survey",
    },
    {
      id: "workout",
      stepNumber: STEP_TWO,
      status: stepState(input.hasLoggedWorkoutToday, readinessDone),
      href: "/online/workout",
    },
    {
      id: "nutrition",
      stepNumber: STEP_THREE,
      status: stepState(input.hasHydrationToday, input.hasLoggedWorkoutToday),
      href: "/online/plan",
    },
    {
      id: "progress",
      stepNumber: STEP_FOUR,
      status: stepState(allSessionsDone, input.hasHydrationToday),
      href: "/online/week",
    },
  ];
  const completionPercent =
    input.totalSessions > 0
      ? Math.min(
          FULL_PERCENT,
          Math.round((input.completedSessions / input.totalSessions) * FULL_PERCENT),
        )
      : 0;
  return { ...prescription, steps, completionPercent };
}
