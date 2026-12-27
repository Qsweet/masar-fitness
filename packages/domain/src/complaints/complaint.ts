/**
 * الشكاوى والاقتراحات (القرار 185). التصنيفات والحالات ومدة الرد من طلب المالك (`docs/CATALOG_2027.md`
 * البندان 33 و34). القسم المسؤول مشتق من التصنيف ولا يُحفظ: تعديل الجدول هنا يسري على كل الطلبات فورًا.
 */
export const COMPLAINT_CATEGORIES = [
  "suggestion",
  "technical",
  "equipment",
  "staff",
  "coaches",
  "cleanliness",
  "billing",
  "membership",
  "pool",
  "other",
] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const COMPLAINT_DEPARTMENTS = [
  "management",
  "technical",
  "facilities",
  "finance",
  "memberships",
] as const;
export type ComplaintDepartment = (typeof COMPLAINT_DEPARTMENTS)[number];

/** الشكوى على الموظفين أو المدربين تذهب إلى الإدارة لا إلى قسمهم. عدّل هذا الجدول وحده لتغيير التوجيه. */
export const DEPARTMENT_OF_CATEGORY: Readonly<Record<ComplaintCategory, ComplaintDepartment>> = {
  suggestion: "management",
  technical: "technical",
  equipment: "facilities",
  staff: "management",
  coaches: "management",
  cleanliness: "facilities",
  billing: "finance",
  membership: "memberships",
  pool: "facilities",
  other: "management",
};

export function categoriesOf(department: ComplaintDepartment): ComplaintCategory[] {
  return COMPLAINT_CATEGORIES.filter((category) => DEPARTMENT_OF_CATEGORY[category] === department);
}

export const COMPLAINT_STATUSES = [
  "new",
  "in_review",
  "in_progress",
  "resolved",
  "closed",
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

/** «تم الحل» تُفتح من جديد إن عاد العميل؛ و«مغلقة» نهائية. */
const NEXT_STATUSES: Readonly<Record<ComplaintStatus, readonly ComplaintStatus[]>> = {
  new: ["in_review", "closed"],
  in_review: ["in_progress", "resolved", "closed"],
  in_progress: ["resolved", "closed"],
  resolved: ["in_progress", "closed"],
  closed: [],
};

export function nextComplaintStatuses(from: ComplaintStatus): readonly ComplaintStatus[] {
  return NEXT_STATUSES[from];
}

export function canMoveComplaint(from: ComplaintStatus, to: ComplaintStatus): boolean {
  return NEXT_STATUSES[from].includes(to);
}

export const COMPLAINT_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type ComplaintPriority = (typeof COMPLAINT_PRIORITIES)[number];
export const DEFAULT_COMPLAINT_PRIORITY: ComplaintPriority = "normal";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** مدة الرد الأول التي حددها المالك: 24 ساعة من الإرسال، على مدار الأسبوع. */
export const COMPLAINT_RESPONSE_HOURS = 24;

/**
 * مدة حفظ مقترحة: سنة من الإغلاق، كطلبات الزوار. **لا يحذف شيء بها**: لا مهمة حذف حتى يقرر المالك المدة
 * (القرار 185)، والمكتوب في الموقع لا يعد بمدة.
 */
export const COMPLAINT_RETENTION_PROPOSED_DAYS = 365;

/** الحالات التي ما زالت تنتظر عملًا. */
export const OPEN_COMPLAINT_STATUSES = [
  "new",
  "in_review",
  "in_progress",
] as const satisfies readonly ComplaintStatus[];

/** الحالات التي لا تنتظر عملًا. */
export const ENDED_COMPLAINT_STATUSES = [
  "resolved",
  "closed",
] as const satisfies readonly ComplaintStatus[];

/** ما أُرسل قبل هذا الوقت بلا رد أول تجاوز المدة. */
export function complaintOverdueCutoff(now: Date): Date {
  return new Date(now.getTime() - COMPLAINT_RESPONSE_HOURS * HOUR_MS);
}

export interface ComplaintClock {
  readonly status: ComplaintStatus;
  readonly createdAt: Date;
  readonly firstRespondedAt: Date | null;
}

export function isComplaintOverdue(complaint: ComplaintClock, now: Date): boolean {
  return (
    complaint.firstRespondedAt === null &&
    OPEN_COMPLAINT_STATUSES.some((status) => status === complaint.status) &&
    complaint.createdAt.getTime() < complaintOverdueCutoff(now).getTime()
  );
}

/** انتهت بلا رد مسجَّل (القرار 185): لا تأخر بعد الإغلاق، فتُعدّ وحدها كي لا تختفي. */
export function isComplaintUnanswered(complaint: Omit<ComplaintClock, "createdAt">): boolean {
  return (
    complaint.firstRespondedAt === null &&
    ENDED_COMPLAINT_STATUSES.some((status) => status === complaint.status)
  );
}

/** تصفية القائمة بحال الرد: متأخرة ما زالت مفتوحة، أو انتهت بلا رد مسجَّل. */
export const COMPLAINT_REPLY_FILTERS = ["overdue", "unanswered"] as const;
export type ComplaintReplyFilter = (typeof COMPLAINT_REPLY_FILTERS)[number];

/** فترات الأعداد في اللوحة بالأيام. */
const WEEK = 7;
const MONTH = 30;
const QUARTER = 90;
const YEAR = 365;
export const COMPLAINT_PERIODS = [WEEK, MONTH, QUARTER, YEAR] as const;
export type ComplaintPeriod = (typeof COMPLAINT_PERIODS)[number];
export const DEFAULT_COMPLAINT_PERIOD: ComplaintPeriod = MONTH;

export function complaintPeriodStart(period: ComplaintPeriod, now: Date): Date {
  return new Date(now.getTime() - period * DAY_MS);
}
