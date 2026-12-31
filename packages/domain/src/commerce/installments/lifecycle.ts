/**
 * دورة خطة التقسيط اليومية (القرار 220): يستحق القسط فيُرسل رابطه، ثم مهلة سماح، ثم تجميد، ثم فقدان الاشتراك.
 * لا تجميد ولا فقدان إلا بعد إرسال تنبيهه والمهلة كاملة من يوم إرساله: تعطل المؤقت أو بوابة الرسائل لا يُحسب على
 * العميل. وانتقال واحد في كل دورة، فلا يقفز متأخر من «نشط» إلى «فاقد» دفعة واحدة.
 */
import { addDays, comparePlainDates, type PlainDate } from "../lifecycle/plain-date";

export const INSTALLMENT_NOTICES = [
  "due",
  "grace_ending",
  "suspended",
  "defaulted",
  "paid",
] as const;
export type InstallmentNotice = (typeof INSTALLMENT_NOTICES)[number];

export interface UnpaidInstallment {
  readonly sequence: number;
  readonly dueOn: PlainDate;
  /** يوم إرسال رابط هذا القسط، أو null إن لم يُرسل. */
  readonly noticeSentOn: PlainDate | null;
}

export interface PlanDay {
  readonly today: PlainDate;
  readonly status: "active" | "suspended";
  readonly graceDays: number;
  readonly freezeDays: number;
  readonly suspendedOn: PlainDate | null;
  /** يوم إرسال تنبيه التجميد الحالي. */
  readonly suspensionSentOn: PlainDate | null;
  /** بترتيب التسلسل. */
  readonly unpaid: readonly UnpaidInstallment[];
}

export interface PlanStep {
  readonly transition: "suspend" | "default" | null;
  /** ما يُدرج في الطابور إن لم يُدرج من قبل: تنبيه واحد لكل قسط ونوع. */
  readonly notices: readonly { readonly sequence: number; readonly kind: InstallmentNotice }[];
}

const NOTHING: PlanStep = { transition: null, notices: [] };

function later(a: PlainDate, b: PlainDate): PlainDate {
  return comparePlainDates(a, b) >= 0 ? a : b;
}

/** آخر يوم سماح للقسط، أو null ما دام رابطه لم يُرسل. */
export function graceEndsOn(item: UnpaidInstallment, graceDays: number): PlainDate | null {
  return item.noticeSentOn === null
    ? null
    : addDays(later(item.dueOn, item.noticeSentOn), graceDays);
}

/** هل تجاوز القسط سماحه؟ به يُعرف أيضًا هل يعود المجمَّد بعد سداد قسط. */
export function isPastGrace(item: UnpaidInstallment, graceDays: number, today: PlainDate): boolean {
  const last = graceEndsOn(item, graceDays);
  return last !== null && comparePlainDates(today, last) > 0;
}

function activeStep(day: PlanDay): PlanStep {
  const { today, graceDays } = day;
  const due = day.unpaid.filter((item) => comparePlainDates(item.dueOn, today) <= 0);
  const late = due.find((item) => isPastGrace(item, graceDays, today));
  if (late !== undefined) {
    return {
      transition: "suspend",
      notices: [{ sequence: late.sequence, kind: "suspended" }],
    };
  }
  const notices = due.flatMap(({ sequence, dueOn, noticeSentOn }) => {
    const last = graceEndsOn({ sequence, dueOn, noticeSentOn }, graceDays);
    // بلا سماح يكون يوم الاستحقاق آخره: رابط القسط يكفي
    const ending = graceDays > 0 && last !== null && comparePlainDates(today, last) === 0;
    return [
      { sequence, kind: "due" as const },
      ...(ending ? [{ sequence, kind: "grace_ending" as const }] : []),
    ];
  });
  return { transition: null, notices };
}

/** يوم فقدان الاشتراك المجمَّد، أو null ما دام تنبيه تجميده لم يُرسل. */
export function lostOn(day: PlanDay): PlainDate | null {
  const { suspendedOn, suspensionSentOn, freezeDays } = day;
  return suspendedOn === null || suspensionSentOn === null
    ? null
    : addDays(later(suspendedOn, suspensionSentOn), freezeDays);
}

function suspendedStep(day: PlanDay): PlanStep {
  const oldest = day.unpaid[0];
  const lost = lostOn(day);
  if (oldest === undefined || lost === null) {
    return NOTHING;
  }
  return comparePlainDates(day.today, lost) < 0
    ? NOTHING
    : { transition: "default", notices: [{ sequence: oldest.sequence, kind: "defaulted" }] };
}

/** ما يجري اليوم لخطة قائمة. */
export function installmentPlanStep(day: PlanDay): PlanStep {
  return day.status === "active" ? activeStep(day) : suspendedStep(day);
}
