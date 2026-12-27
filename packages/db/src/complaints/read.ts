/**
 * قراءة الشكاوى للوحة (القرار 185). كل استعلام مقيَّد بنادي الموظف، وكل قراءة سطر تدقيق في معاملتها: فشل
 * السطر يمنع العرض. القائمة بلا نص الشكوى ولا جوال صاحبها؛ يظهران في صفحتها وحدها.
 */
import {
  categoriesOf,
  complaintOverdueCutoff,
  COMPLAINT_CATEGORIES,
  ENDED_COMPLAINT_STATUSES,
  OPEN_COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintDepartment,
  type ComplaintPriority,
  type ComplaintReplyFilter,
  type ComplaintStatus,
} from "@masar/domain";
import type { Db } from "../client";
import type { StaffAuditActor } from "../commerce/audit";
import { ensureTransaction } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { auditComplaint } from "./actions";
import { asCategory, asPriority, asStatus } from "./codes";

export interface ComplaintReader {
  readonly clubId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface ComplaintFilter {
  readonly status?: ComplaintStatus | undefined;
  readonly category?: ComplaintCategory | undefined;
  readonly department?: ComplaintDepartment | undefined;
  readonly priority?: ComplaintPriority | undefined;
  readonly reply?: ComplaintReplyFilter | undefined;
  /** رقم مرجعي بصيغته المحفوظة. */
  readonly reference?: string | undefined;
}

export interface ComplaintPageQuery extends ComplaintFilter {
  readonly limit: number;
  readonly offset: number;
}

interface ComplaintCodes {
  readonly status: ComplaintStatus;
  readonly category: ComplaintCategory;
  readonly priority: ComplaintPriority;
}

export interface ComplaintRow extends ComplaintCodes {
  readonly id: string;
  readonly reference: string;
  readonly name: string;
  readonly assigneeName: string | null;
  readonly createdAt: Date;
  readonly firstRespondedAt: Date | null;
}

export interface ComplaintNoteRow {
  readonly id: string;
  readonly authorName: string;
  readonly body: string;
  readonly createdAt: Date;
}

export interface ComplaintDetail extends ComplaintRow {
  readonly description: string;
  readonly mobile: string;
  readonly email: string | null;
  readonly relatedNumber: string | null;
  readonly locale: string;
  readonly assigneeId: string | null;
  readonly statusChangedAt: Date;
  readonly revision: number;
  readonly notes: readonly ComplaintNoteRow[];
}

function overdueWhere(now: Date): Prisma.ComplaintWhereInput {
  return {
    firstRespondedAt: null,
    status: { in: [...OPEN_COMPLAINT_STATUSES] },
    createdAt: { lt: complaintOverdueCutoff(now) },
  };
}

const UNANSWERED: Prisma.ComplaintWhereInput = {
  firstRespondedAt: null,
  status: { in: [...ENDED_COMPLAINT_STATUSES] },
};

function filterWhere(filter: ComplaintFilter, now: Date): Prisma.ComplaintWhereInput[] {
  return [
    ...(filter.status === undefined ? [] : [{ status: filter.status }]),
    ...(filter.category === undefined ? [] : [{ category: filter.category }]),
    ...(filter.department === undefined
      ? []
      : [{ category: { in: categoriesOf(filter.department) } }]),
    ...(filter.priority === undefined ? [] : [{ priority: filter.priority }]),
    ...(filter.reference === undefined ? [] : [{ reference: filter.reference }]),
    ...(filter.reply === "overdue" ? [overdueWhere(now)] : []),
    ...(filter.reply === "unanswered" ? [UNANSWERED] : []),
  ];
}

const ROW_SELECT = {
  id: true,
  reference: true,
  name: true,
  status: true,
  category: true,
  priority: true,
  createdAt: true,
  firstRespondedAt: true,
  assignee: { select: { displayName: true } },
} as const;

type StoredRow = Prisma.ComplaintGetPayload<{ select: typeof ROW_SELECT }>;

function toRow({ assignee, ...row }: StoredRow): ComplaintRow {
  return {
    id: row.id,
    reference: row.reference,
    name: row.name,
    createdAt: row.createdAt,
    firstRespondedAt: row.firstRespondedAt,
    status: asStatus(row.status),
    category: asCategory(row.category),
    priority: asPriority(row.priority),
    assigneeName: assignee?.displayName ?? null,
  };
}

export function listComplaints(
  db: Db,
  reader: ComplaintReader,
  query: ComplaintPageQuery,
): Promise<{ readonly rows: ComplaintRow[]; readonly total: number }> {
  const where = { clubId: reader.clubId, AND: filterWhere(query, reader.now) };
  return ensureTransaction(db, async (tx) => {
    const rows = await tx.complaint.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: query.offset,
      take: query.limit,
      select: ROW_SELECT,
    });
    const total = await tx.complaint.count({ where });
    await auditComplaint(tx, {
      clubId: reader.clubId,
      actor: reader.actor,
      action: "complaints_viewed",
      data: { count: rows.length },
      at: reader.now,
    });
    return { rows: rows.map(toRow), total };
  });
}

/** الشكوى كاملة بملاحظاتها، أو null لمعرّف مجهول أو لنادٍ آخر (بلا سطر تدقيق). */
export function openComplaint(
  db: Db,
  reader: ComplaintReader,
  id: string,
): Promise<ComplaintDetail | null> {
  return ensureTransaction(db, async (tx) => {
    const row = await tx.complaint.findFirst({
      where: { id, clubId: reader.clubId },
      include: {
        assignee: { select: { displayName: true } },
        notes: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          include: { author: { select: { displayName: true } } },
        },
      },
    });
    if (row === null) {
      return null;
    }
    await auditComplaint(tx, {
      clubId: reader.clubId,
      actor: reader.actor,
      action: "complaint_viewed",
      data: { complaintId: row.id },
      at: reader.now,
    });
    const { description, mobile, email, relatedNumber, locale } = row;
    const { assigneeId, statusChangedAt, revision } = row;
    const notes = row.notes.map((note) => ({
      id: note.id,
      authorName: note.author.displayName,
      body: note.body,
      createdAt: note.createdAt,
    }));
    const own = { description, mobile, email, relatedNumber, locale };
    return { ...toRow(row), ...own, assigneeId, statusChangedAt, revision, notes };
  });
}

export interface ComplaintCount {
  readonly category: ComplaintCategory;
  readonly total: number;
  readonly open: number;
  readonly overdue: number;
  /** حُلّت أو أُغلقت بلا رد مسجَّل. */
  readonly unanswered: number;
}

/** عدّاد القائمة الجانبية: جديدة لم يبدأها أحد، أو مفتوحة تجاوزت مدة الرد. عدد وحده: لا سطر تدقيق. */
export function countComplaintsWaiting(db: Db, clubId: string, now: Date): Promise<number> {
  return db.complaint.count({ where: { clubId, OR: [{ status: "new" }, overdueWhere(now)] } });
}

/** أعداد ما أُرسل منذ `since` لكل تصنيف، والأصفار ظاهرة. أعداد وحدها: لا سطر تدقيق. */
export async function countComplaints(
  db: Db,
  clubId: string,
  since: Date,
  now: Date,
): Promise<ComplaintCount[]> {
  const grouped = async (extra: Prisma.ComplaintWhereInput) => {
    const groups = await db.complaint.groupBy({
      by: ["category"],
      where: { clubId, createdAt: { gte: since }, AND: [extra] },
      _count: { _all: true },
    });
    return new Map(groups.map((group) => [group.category, group._count._all]));
  };
  const [total, open, overdue, unanswered] = await Promise.all([
    grouped({}),
    grouped({ status: { in: [...OPEN_COMPLAINT_STATUSES] } }),
    grouped(overdueWhere(now)),
    grouped(UNANSWERED),
  ]);
  return COMPLAINT_CATEGORIES.map((category) => ({
    category,
    total: total.get(category) ?? 0,
    open: open.get(category) ?? 0,
    overdue: overdue.get(category) ?? 0,
    unanswered: unanswered.get(category) ?? 0,
  }));
}
