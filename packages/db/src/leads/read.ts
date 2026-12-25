/**
 * قراءة طلبات الزوار للوحة (القرار 162). كل استعلام مقيَّد بنادي الموظف: `clubId` إلزامي في التوقيع، فلا
 * قراءة عابرة للأندية. وكل فتح للقائمة سطر تدقيق بالعدد وحده، بلا اسم ولا جوال.
 */
import type { LeadKind } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";

export const LEADS_READ_ACTION = "leads_viewed";

export interface LeadListQuery {
  readonly clubId: string;
  readonly kind?: LeadKind;
  /** رمز تذكرة التجربة بمطابقة تامة (بحث الاستقبال). */
  readonly trialCode?: string;
  readonly limit: number;
}

export interface LeadRequestRow {
  readonly id: string;
  readonly kind: LeadKind;
  readonly name: string;
  readonly mobile: string | null;
  readonly locale: string;
  readonly trialGoal: string | null;
  readonly trialSlot: string | null;
  readonly trialCode: string | null;
  readonly interest: string | null;
  readonly message: string | null;
  readonly createdAt: Date;
  /** عدد طلبات النوع نفسه بالجوال نفسه في هذا النادي (1 = لا تكرار)؛ بلا جوال 1. */
  readonly sameMobileCount: number;
}

async function countByMobile(
  db: Db,
  clubId: string,
  mobiles: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  if (mobiles.length === 0) {
    return new Map();
  }
  const groups = await db.leadRequest.groupBy({
    by: ["kind", "mobile"],
    where: { clubId, mobile: { in: [...mobiles] } },
    _count: { _all: true },
  });
  return new Map(groups.map((group) => [`${group.kind}:${group.mobile ?? ""}`, group._count._all]));
}

/** الأحدث أولًا، بحد أقصى `limit`. */
export async function listLeadRequests(db: Db, query: LeadListQuery): Promise<LeadRequestRow[]> {
  const rows = await db.leadRequest.findMany({
    where: {
      clubId: query.clubId,
      ...(query.kind === undefined ? {} : { kind: query.kind }),
      ...(query.trialCode === undefined ? {} : { trialCode: query.trialCode }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit,
    omit: { clubId: true },
  });
  const mobiles = [...new Set(rows.flatMap((row) => (row.mobile === null ? [] : [row.mobile])))];
  const counts = await countByMobile(db, query.clubId, mobiles);
  return rows.map((row) => ({
    ...row,
    sameMobileCount: counts.get(`${row.kind}:${row.mobile ?? ""}`) ?? 1,
  }));
}

export interface LeadsRead {
  readonly clubId: string;
  readonly actor: StaffAuditActor;
  readonly count: number;
  readonly now: Date;
}

/** سطر واحد لكل فتح للقائمة: من قرأ ومتى وكم صفًّا. الكيان النادي لأن الصفحة قائمة لا سجل واحد. */
export async function recordLeadsRead(db: Db, read: LeadsRead): Promise<void> {
  await writeAudit(db, {
    clubId: read.clubId,
    entityType: "club",
    entityId: read.clubId,
    action: LEADS_READ_ACTION,
    fromState: null,
    toState: null,
    actor: read.actor,
    data: { count: read.count },
    at: read.now,
  });
}
