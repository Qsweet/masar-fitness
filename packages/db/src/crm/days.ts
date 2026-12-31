/** أيام `YYYY-MM-DD` كما يقرؤها نظام علاقات العملاء. */
const DATE_LENGTH = 10;
const MS_PER_DAY = 86_400_000;

export const day = (value: Date | null): string | null =>
  value === null ? null : value.toISOString().slice(0, DATE_LENGTH);

/** `ends_on` عندنا حدّ غير مشمول، والنظام الآخر يخزّن آخر يوم مشمول. */
export const lastDay = (endsOn: Date | null): string | null =>
  endsOn === null ? null : day(new Date(endsOn.getTime() - MS_PER_DAY));
