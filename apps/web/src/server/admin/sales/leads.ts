import "server-only";
import { listLeadRequests, recordLeadsRead, staffActor, type LeadRequestRow } from "@masar/db";
import {
  DomainError,
  hasPermission,
  LEAD_KINDS,
  maskSaudiMobile,
  TRIAL_PASS_PATTERN,
  type LeadKind,
} from "@masar/domain";
import { LEADS_LIST_LIMIT } from "@/config/leads";
import { getDb } from "@/server/db";
import type { StaffContext } from "../session";

/**
 * قراءة الموظفين لطلبات الزوار (القرار 162). الفحص مكرر هنا لا في الصفحة وحدها، والنادي من جلسة الموظف
 * لا من الرابط، وسطر التدقيق يُكتب قبل أن يرجع أي صف: فشل كتابته يمنع العرض (نمط القرار 159).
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
  if (code === "") {
    return { kind, code: null, trialCode: null };
  }
  return { kind, code, trialCode: TRIAL_PASS_PATTERN.test(code) ? code : null };
}

export function leadsHref(base: string, kind: LeadKind | null): string {
  return kind === null ? base : `${base}?tab=${kind}`;
}

async function readRows(clubId: string, filter: LeadsFilter): Promise<LeadRequestRow[]> {
  if (filter.code !== null && filter.trialCode === null) {
    return [];
  }
  return listLeadRequests(getDb(), {
    clubId,
    limit: LEADS_LIST_LIMIT,
    ...(filter.trialCode === null ? {} : { trialCode: filter.trialCode }),
    ...(filter.kind === null || filter.trialCode !== null ? {} : { kind: filter.kind }),
  });
}

/** الجوال كاملًا لمن يملك `customers.reveal_phone` وحده؛ ولغيره مقنَّعًا. */
function shownMobile(row: LeadRequestRow, full: boolean): string | null {
  if (row.mobile === null || full) {
    return row.mobile;
  }
  return maskSaudiMobile(row.mobile, MASK_VISIBLE_DIGITS);
}

export async function listLeadsForStaff(
  { staff }: Reader,
  filter: LeadsFilter,
  now: Date,
): Promise<LeadRequestRow[]> {
  if (!hasPermission(staff.role, "customers.read")) {
    throw new DomainError("invariant", "leads.read_forbidden");
  }
  const rows = await readRows(staff.clubId, filter);
  await recordLeadsRead(getDb(), {
    clubId: staff.clubId,
    actor: staffActor(staff.id),
    count: rows.length,
    now,
  });
  const full = hasPermission(staff.role, "customers.reveal_phone");
  return rows.map((row) => ({ ...row, mobile: shownMobile(row, full) }));
}
