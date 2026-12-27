import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_DEPARTMENTS,
  COMPLAINT_PERIODS,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  DEFAULT_COMPLAINT_PERIOD,
  parseComplaintReference,
  type ComplaintCategory,
  type ComplaintDepartment,
  type ComplaintPeriod,
  type ComplaintPriority,
  type ComplaintStatus,
} from "@masar/domain";
import { COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import { COMPLAINT_LIMITS_TEXT } from "@/config/complaints";

/** مرشحات قائمة الشكاوى من الرابط (القرار 185): رموز معروفة وحدها، ولا شيء منها يحدد النادي. */
export interface ComplaintsFilter {
  readonly status: ComplaintStatus | undefined;
  readonly category: ComplaintCategory | undefined;
  readonly department: ComplaintDepartment | undefined;
  readonly priority: ComplaintPriority | undefined;
  readonly overdue: boolean;
  /** ما كُتب في حقل الرقم، أو فارغ. */
  readonly typed: string;
  /** بصيغته المحفوظة؛ undefined إن لم يُكتب أو خالف الصيغة. */
  readonly reference: string | undefined;
  /** تبدأ من 1. */
  readonly page: number;
}

type Query = Readonly<Record<string, string | string[] | undefined>>;
export const OVERDUE_ONLY = "yes";
const PAGE_SHAPE = /^[1-9][0-9]{0,3}$/;

function single(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function oneOf<T extends string>(codes: readonly T[], value: string): T | undefined {
  return codes.find((code) => code === value);
}

export function parseComplaintsQuery(query: Query): ComplaintsFilter {
  const typed = single(query.ref).slice(0, COMPLAINT_LIMITS_TEXT.reference);
  const page = single(query.page);
  return {
    status: oneOf(COMPLAINT_STATUSES, single(query.status)),
    category: oneOf(COMPLAINT_CATEGORIES, single(query.category)),
    department: oneOf(COMPLAINT_DEPARTMENTS, single(query.department)),
    priority: oneOf(COMPLAINT_PRIORITIES, single(query.priority)),
    overdue: single(query.overdue) === OVERDUE_ONLY,
    typed,
    reference: parseComplaintReference(typed) ?? undefined,
    page: PAGE_SHAPE.test(page) ? Number(page) : 1,
  };
}

/** رابط القائمة بمرشحاتها، للصفحة المطلوبة. */
export function complaintsHref(filter: ComplaintsFilter, page = 1): string {
  const { status, category, department, priority, typed, overdue } = filter;
  const values = {
    ref: typed,
    status,
    category,
    department,
    priority,
    overdue: overdue ? OVERDUE_ONLY : undefined,
    page: page > 1 ? String(page) : undefined,
  };
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") {
      query.set(name, value);
    }
  }
  const search = query.toString();
  return search === "" ? COMPLAINT_ADMIN_ROUTES.list : `${COMPLAINT_ADMIN_ROUTES.list}?${search}`;
}

export function isFiltered(filter: ComplaintsFilter): boolean {
  return complaintsHref(filter) !== COMPLAINT_ADMIN_ROUTES.list;
}

export function parseComplaintPeriod(query: Query): ComplaintPeriod {
  const days = single(query.days);
  return COMPLAINT_PERIODS.find((period) => String(period) === days) ?? DEFAULT_COMPLAINT_PERIOD;
}
