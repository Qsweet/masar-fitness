import type { CheckDays, CheckGoal, CheckObstacle, TrialGoal, TrialSlot } from "@masar/domain";

/**
 * منطق «اختبر لياقتك» في المتصفح (القرار 195). محلي لا من `@masar/domain`: مكوّن المتصفح لا يستورد النطاق وقت
 * التشغيل (حجم الصفحة العامة)، و`satisfies` يُسقط البناء إن خالفت المفاتيح.
 */
export type Stairs = "easy" | "breath" | "stop";
export type Sitting = "low" | "mid" | "high";

export interface Answers {
  readonly goal: CheckGoal;
  readonly days: CheckDays;
  readonly stairs: Stairs;
  readonly sitting: Sitting;
  readonly obstacle: CheckObstacle;
  readonly slot: TrialSlot;
}
export type QuestionKey = keyof Answers;
export type AnswerKey = Answers[QuestionKey];

export const QUESTIONS = {
  goal: ["fat_loss", "muscle", "fitness"],
  days: ["zero", "one", "some", "many"],
  stairs: ["easy", "breath", "stop"],
  sitting: ["low", "mid", "high"],
  obstacle: ["time", "boredom", "knowledge", "motivation"],
  slot: ["morning", "afternoon", "evening"],
} as const satisfies { readonly [K in QuestionKey]: readonly Answers[K][] };

export const QUESTION_ORDER = [
  "goal",
  "days",
  "stairs",
  "sitting",
  "obstacle",
  "slot",
] as const satisfies readonly QuestionKey[];

/** نقاط كل إجابة من مئة: الحركة 40، والنفَس 35، والجلوس 25. */
export const PART_MAX = { days: 40, stairs: 35, sitting: 25 } as const;
export type ScorePart = keyof typeof PART_MAX;
export const SCORE_PARTS = ["days", "stairs", "sitting"] as const satisfies readonly ScorePart[];

const DAYS_POINTS: Readonly<Record<CheckDays, number>> = { zero: 5, one: 18, some: 32, many: 40 };
const STAIRS_POINTS: Readonly<Record<Stairs, number>> = { easy: 35, breath: 22, stop: 8 };
const SITTING_POINTS: Readonly<Record<Sitting, number>> = { low: 25, mid: 16, high: 7 };

const BASE_FROM = 45;
const READY_FROM = 75;

export type Band = "start" | "base" | "ready";

export interface CheckResult {
  readonly score: number;
  readonly band: Band;
  readonly points: Readonly<Record<ScorePart, number>>;
  /** أبعد الأجزاء عن حدّه: منه «أسرع مكسب». `keep` حين تبلغ كلها حدّها. */
  readonly gain: ScorePart | "keep";
}

function bandOf(score: number): Band {
  if (score >= READY_FROM) {
    return "ready";
  }
  return score >= BASE_FROM ? "base" : "start";
}

export function computeCheck(answers: Answers): CheckResult {
  const points = {
    days: DAYS_POINTS[answers.days],
    stairs: STAIRS_POINTS[answers.stairs],
    sitting: SITTING_POINTS[answers.sitting],
  };
  const score = points.days + points.stairs + points.sitting;
  const share = (part: ScorePart) => points[part] / PART_MAX[part];
  const weakest = SCORE_PARTS.reduce((low, part) => (share(part) < share(low) ? part : low));
  return { score, band: bandOf(score), points, gain: share(weakest) < 1 ? weakest : "keep" };
}

export type SessionCount = "two" | "three" | "four";
type FourWeeks = readonly [SessionCount, SessionCount, SessionCount, SessionCount];

const SESSIONS: Readonly<Record<CheckDays, FourWeeks>> = {
  zero: ["two", "two", "three", "three"],
  one: ["two", "two", "three", "three"],
  some: ["three", "three", "three", "four"],
  many: ["four", "four", "four", "four"],
};

/** عدد الحصص يبدأ مما يفعله الآن، فلا قفزة في الأسبوع الأول. ومن يتوقف على الدرج يبدأ بأخفّها مهما تمرّن. */
export function weeklySessions({ days, stairs }: Pick<Answers, "days" | "stairs">): FourWeeks {
  return stairs === "stop" ? SESSIONS.zero : SESSIONS[days];
}

/** قائمة هدف التذكرة القائمة: «رفع اللياقة» يقابله «حرق الدهون واللياقة». */
export function trialGoalOf(goal: CheckGoal): TrialGoal {
  return goal === "muscle" ? "muscle" : "fat_loss";
}

/** الإجابات كاملة، أو null ما دام سؤال بلا إجابة. */
export function completeAnswers(answers: Partial<Answers>): Answers | null {
  const { goal, days, stairs, sitting, obstacle, slot } = answers;
  return goal && days && stairs && sitting && obstacle && slot
    ? { goal, days, stairs, sitting, obstacle, slot }
    : null;
}
