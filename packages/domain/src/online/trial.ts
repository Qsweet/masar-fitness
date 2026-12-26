/**
 * التجربة المجانية ليلا ستارت (القرار 184): مدتها أيام كاملة من لحظة فتح الرابط، وما يُفتح فيها أول جلسات
 * البرنامج بعدد أيامها. المدة تُثبَّت عند البدء، فتغيير الإعداد لاحقًا لا يمس تجربة قائمة.
 */
export const TRIAL_DAYS = { min: 1, max: 7 } as const;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** رسالة قرب النهاية قبلها بيوم، ولتجربة اليوم الواحد قبلها بست ساعات. */
const ENDING_NOTICE_HOURS = 24;
const ONE_DAY_NOTICE_HOURS = 6;

/** عدد الأيام من نص الإعداد، أو null لما هو خارج الحدود: التجربة تبقى مغلقة ولا يُخمَّن رقم. */
export function parseTrialDays(value: string): number | null {
  const days = /^\d$/.test(value) ? Number(value) : 0;
  return days >= TRIAL_DAYS.min && days <= TRIAL_DAYS.max ? days : null;
}

export function trialEndsAt(startedAt: Date, days: number): Date {
  return new Date(startedAt.getTime() + days * DAY_MS);
}

export function trialEndingNoticeAt(expiresAt: Date, days: number): Date {
  const hours = days === 1 ? ONE_DAY_NOTICE_HOURS : ENDING_NOTICE_HOURS;
  return new Date(expiresAt.getTime() - hours * HOUR_MS);
}

/** لحظة النهاية نفسها خارج التجربة. */
export function isTrialOpen(trial: { readonly expiresAt: Date }, now: Date): boolean {
  return trial.expiresAt.getTime() > now.getTime();
}

const TENTHS = 1000;
const TENTHS_PER_PERCENT = 10;

/** نسبة من اشترك بعد أن بدأ التجربة، بخانة عشرية واحدة، أو null بلا تجارب. */
export function trialConversionPercent(converted: number, started: number): number | null {
  return started === 0 ? null : Math.round((converted * TENTHS) / started) / TENTHS_PER_PERCENT;
}
