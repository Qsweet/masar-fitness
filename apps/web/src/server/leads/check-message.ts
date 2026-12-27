import type { CheckDays, CheckGoal, CheckObstacle, FitnessCheckLead } from "@masar/domain";

/** سطر يقرؤه الموظف قبل الاتصال، بالعربية دائمًا. مفاتيح مغلقة: لا نص من الزائر يدخله. */
const GOAL: Readonly<Record<CheckGoal, string>> = {
  fat_loss: "إنزال الوزن",
  muscle: "بناء العضل والقوة",
  fitness: "رفع اللياقة",
};
const DAYS: Readonly<Record<CheckDays, string>> = {
  zero: "لا يتمرن",
  one: "يوم في الأسبوع",
  some: "يومان أو ثلاثة في الأسبوع",
  many: "أربعة أيام أو أكثر",
};
const OBSTACLE: Readonly<Record<CheckObstacle, string>> = {
  time: "الوقت",
  boredom: "الملل",
  knowledge: "لا يعرف كيف يبدأ",
  motivation: "الحماس يختفي",
};

export function checkMessage(check: FitnessCheckLead): string {
  return `من «اختبر لياقتك» — الهدف: ${GOAL[check.goal]} — التمرين الآن: ${DAYS[check.days]} — ما يوقفه: ${OBSTACLE[check.obstacle]}`;
}
