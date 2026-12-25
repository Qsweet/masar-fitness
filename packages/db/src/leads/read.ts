/**
 * قراءة طلبات الزوار للوحة (القرار 162). كل استعلام مقيَّد بنادي الموظف: `clubId` إلزامي في التوقيع، فلا
 * قراءة عابرة للأندية. وكل فتح للقائمة سطر تدقيق بالعدد وحده، بلا اسم ولا جوال.
 */
import { DomainError, err, ok, type LeadKind, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction } from "../commerce/transaction";

export const LEADS_READ_ACTION = "leads_viewed";
export const LEAD_PHONE_REVEALED_ACTION = "lead_phone_revealed";

export interface LeadListQuery {
  readonly clubId: string;
  readonly kind?: LeadKind;
  /** رمز تذكرة التجربة بمطابقة تامة (بحث الاستقبال). */
  readonly trialCode?: string;
  readonly limit: number;
  /** صفوف تُتخطى (الصفحات الأقدم). */
  readonly offset?: number;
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
  readonly trialExpiresAt: Date | null;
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

export interface LeadPage {
  readonly rows: LeadRequestRow[];
  /** كل ما يطابق التصفية في النادي، لا الصفحة وحدها. */
  readonly total: number;
}

/** الأحدث أولًا، صفحة بحد `limit` بعد `offset`. */
export async function listLeadRequests(db: Db, query: LeadListQuery): Promise<LeadPage> {
  const where = {
    clubId: query.clubId,
    ...(query.kind === undefined ? {} : { kind: query.kind }),
    ...(query.trialCode === undefined ? {} : { trialCode: query.trialCode }),
  };
  const [rows, total] = await Promise.all([
    db.leadRequest.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.offset ?? 0,
      take: query.limit,
      omit: { clubId: true },
    }),
    db.leadRequest.count({ where }),
  ]);
  const mobiles = [...new Set(rows.flatMap((row) => (row.mobile === null ? [] : [row.mobile])))];
  const counts = await countByMobile(db, query.clubId, mobiles);
  return {
    rows: rows.map((row) => ({
      ...row,
      sameMobileCount: counts.get(`${row.kind}:${row.mobile ?? ""}`) ?? 1,
    })),
    total,
  };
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

export interface RevealLeadMobileInput {
  readonly clubId: string;
  readonly leadId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

/**
 * يكشف جوال طلب واحد ويكتب سطر تدقيقه في المعاملة نفسها: بلا سطر لا رقم (نمط `revealCustomerPhone`).
 * السطر يسمّي الطلب (`leadId`) ونوعه، ولا يحمل الرقم. كيانه النادي: قيد `audit_logs` على أنواع الكيانات
 * قائم، وتوسيعه تعديل لجدول قائم خارج هذا الترحيل. طلب نادٍ آخر أو بلا جوال: `lead.not_found` بلا سطر.
 */
export async function revealLeadMobile(
  db: Db,
  input: RevealLeadMobileInput,
): Promise<Result<string, DomainError>> {
  return inTransaction(db, async (tx) => {
    const lead = await tx.leadRequest.findFirst({
      where: { id: input.leadId, clubId: input.clubId },
      select: { id: true, kind: true, mobile: true },
    });
    const mobile = lead?.mobile;
    if (lead === null || typeof mobile !== "string") {
      return err(new DomainError("not_found", "lead.not_found"));
    }
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: LEAD_PHONE_REVEALED_ACTION,
      fromState: null,
      toState: null,
      actor: input.actor,
      data: { leadId: lead.id, kind: lead.kind },
      at: input.now,
    });
    return ok(mobile);
  });
}
