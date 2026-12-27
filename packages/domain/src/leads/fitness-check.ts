/**
 * «اختبر لياقتك في دقيقة» (القرار 195): مفاتيح ما يُحفظ مع طلب الزائر. الدرجة وإجابتا الدرج والجلوس تبقى في
 * المتصفح ولا تصل الخادم. النصوص في الواجهة، والمحفوظ سطر عربي يقرؤه الموظف.
 */
export const CHECK_GOALS = ["fat_loss", "muscle", "fitness"] as const;
export type CheckGoal = (typeof CHECK_GOALS)[number];
export const CHECK_DAYS = ["zero", "one", "some", "many"] as const;
export type CheckDays = (typeof CHECK_DAYS)[number];
export const CHECK_OBSTACLES = ["time", "boredom", "knowledge", "motivation"] as const;
export type CheckObstacle = (typeof CHECK_OBSTACLES)[number];

export interface FitnessCheckLead {
  readonly goal: CheckGoal;
  readonly days: CheckDays;
  readonly obstacle: CheckObstacle;
}
