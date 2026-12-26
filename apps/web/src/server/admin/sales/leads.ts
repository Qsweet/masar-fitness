import "server-only";
import {
  listLeadRequests,
  recordLeadsRead,
  resetTrialLead,
  revealLeadMobile,
  staffActor,
  type LeadPage,
  type LeadRequestRow,
} from "@masar/db";
import {
  DomainError,
  err,
  type Permission,
  hasPermission,
  LEAD_KINDS,
  maskSaudiMobile,
  TRIAL_PASS_PATTERN,
  type LeadKind,
  type Result,
} from "@masar/domain";
import { LEADS_PAGE_SIZE } from "@/config/leads";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import type { StaffContext } from "../session";
import { allowPhoneReveal } from "../throttle";

/**
 * قراءة الموظفين لطلبات الزوار (القرار 162). الفحص مكرر هنا لا في الصفحة وحدها، والنادي من جلسة الموظف
 * لا من الرابط، وسطر التدقيق يُكتب قبل أن يرجع أي صف: فشل كتابته يمنع العرض (نمط القرار 159).
 * الجوال في القائمة مقنَّع دائمًا؛ الرقم الكامل يُكشف صفًّا صفًّا بـ`revealLeadPhone`، كما في الطلبات والعملاء.
 */
type Reader = Pick<StaffContext, "staff">;

const MASK_VISIBLE_DIGITS = 4;
const CODE_MAX_LENGTH = 16;

export interface LeadsFilter {
  readonly kind: LeadKind | null;
  /** ما كُتب في حقل الرمز، أو null. */
  readonly code: string | null;
  /** الرمز بصيغته الصحيحة، أو null إن لم يُكتب أو كانت صيغته خاطئة. */
  readonly trialCode: string | null;
  /** تبدأ من 1. */
  readonly page: number;
}

function single(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** `tab` و`code` من الرابط: قيم مجهولة تُهمل، ولا شيء منها يحدد النادي. */
export function parseLeadsQuery(
  query: Readonly<Record<string, string | string[] | undefined>>,
): LeadsFilter {
  const kind = LEAD_KINDS.find((candidate) => candidate === single(query.tab)) ?? null;
  const code = single(query.code).toUpperCase().slice(0, CODE_MAX_LENGTH);
  const typed = single(query.page);
  const page = /^[0-9]{1,4}$/.test(typed) ? Math.max(Number(typed), 1) : 1;
  if (code === "") {
    return { kind, code: null, trialCode: null, page };
  }
  return { kind, code, trialCode: TRIAL_PASS_PATTERN.test(code) ? code : null, page };
}

/** رابط القائمة بتبويبها، وببحثها وصفحتها إن وُجدا. */
export function leadsHref(
  base: string,
  kind: LeadKind | null,
  more: { readonly code?: string | null; readonly page?: number } = {},
): string {
  const query = new URLSearchParams();
  if (kind !== null) {
    query.set("tab", kind);
  }
  if (more.code !== undefined && more.code !== null) {
    query.set("code", more.code);
  }
  if (more.page !== undefined && more.page > 1) {
    query.set("page", String(more.page));
  }
  const search = query.toString();
  return search === "" ? base : `${base}?${search}`;
}

async function readRows(clubId: string, filter: LeadsFilter): Promise<LeadPage> {
  if (filter.code !== null && filter.trialCode === null) {
    return { rows: [], total: 0 };
  }
  return listLeadRequests(getDb(), {
    clubId,
    limit: LEADS_PAGE_SIZE,
    offset: (filter.page - 1) * LEADS_PAGE_SIZE,
    ...(filter.trialCode === null ? {} : { trialCode: filter.trialCode }),
    ...(filter.kind === null || filter.trialCode !== null ? {} : { kind: filter.kind }),
  });
}

/** قائمة بجوالات مقنَّعة: آخر أربعة أرقام تطابق رمز التذكرة، وغير السعودي يُقنَّع كله. */
function masked(row: LeadRequestRow): LeadRequestRow {
  return row.mobile === null
    ? row
    : { ...row, mobile: maskSaudiMobile(row.mobile, MASK_VISIBLE_DIGITS) };
}

export async function listLeadsForStaff(
  { staff }: Reader,
  filter: LeadsFilter,
  now: Date,
): Promise<LeadPage> {
  if (!hasPermission(staff.role, "customers.read")) {
    throw new DomainError("invariant", "leads.read_forbidden");
  }
  const { rows, total } = await readRows(staff.clubId, filter);
  await recordLeadsRead(getDb(), {
    clubId: staff.clubId,
    actor: staffActor(staff.id),
    count: rows.length,
    now,
  });
  return { rows: rows.map(masked), total };
}

/**
 * كشف جوال طلب واحد: الصلاحية تُفحص هنا أيضًا، والحد هو حد كشف الجوال القائم لكل موظف، وسطر التدقيق
 * باسم الطلب يُكتب في معاملة القراءة نفسها. طلب نادٍ آخر `lead.not_found`.
 */
export async function revealLeadPhone(
  { staff }: Reader,
  leadId: string,
  now: Date,
): Promise<Result<string, DomainError>> {
  if (!hasPermission(staff.role, "customers.reveal_phone")) {
    return err(new DomainError("forbidden", "sales.invalid_request"));
  }
  if (!allowPhoneReveal(staff.id)) {
    logger.warn("admin.phone_reveal_throttled", { staffId: staff.id, source: "lead" });
    return err(new DomainError("forbidden", "customers.too_many_reveals"));
  }
  return revealLeadMobile(getDb(), {
    clubId: staff.clubId,
    leadId,
    actor: staffActor(staff.id),
    now,
  });
}

/**
 * صلاحية إلغاء تذكرة تجربة: حذف لا رجعة فيه، فهو للمالك والمدير وحدهما. `orders.settle` أقرب صلاحية قائمة
 * في المبيعات يملكانها ولا يملكها دور المبيعات؛ لم تُضف صلاحية جديدة.
 */
export const TRIAL_RESET_PERMISSION: Permission = "orders.settle";

/**
 * إلغاء تذكرة تجربة (القرار 162): يحذف صف الطلب في نادي الموظف فيطلب الجوال تذكرة جديدة. الصلاحية تُفحص
 * هنا أيضًا، وسطر التدقيق يُكتب في معاملة الحذف: فشله يُبقي الصف. طلب نادٍ آخر أو استفسار: `lead.not_found`.
 */
export async function resetTrialPass(
  { staff }: Reader,
  leadId: string,
  now: Date,
): Promise<Result<null, DomainError>> {
  if (!hasPermission(staff.role, TRIAL_RESET_PERMISSION)) {
    return err(new DomainError("forbidden", "sales.invalid_request"));
  }
  return resetTrialLead(getDb(), {
    clubId: staff.clubId,
    leadId,
    actor: staffActor(staff.id),
    now,
  });
}
