/**
 * معالجة الشكوى من اللوحة (القرار 185). كل فعل يقفل صفها، ويقارن نسختها بما رآه الموظف، ويكتب سطر تدقيقه في
 * المعاملة نفسها: موظفان على الشكوى نفسها ينجح أولهما، ويُطلب من الثاني تحديث الصفحة.
 */
import {
  canMoveComplaint,
  DomainError,
  err,
  hasPermission,
  isComplaintUnanswered,
  ok,
  type ComplaintPriority,
  type ComplaintStatus,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { inTransaction, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { auditComplaint, type ComplaintAudit } from "./actions";
import { asPriority, asStatus } from "./codes";
import type { ComplaintReader } from "./read";

export interface ComplaintTarget {
  readonly id: string;
  /** نسخة الشكوى التي رُسم منها النموذج. */
  readonly revision: number;
}

interface LockedComplaint {
  readonly status: ComplaintStatus;
  readonly priority: ComplaintPriority;
  readonly assigneeId: string | null;
  readonly firstRespondedAt: Date | null;
}

interface Change {
  readonly data: Prisma.ComplaintUncheckedUpdateInput;
  readonly audit: Pick<ComplaintAudit, "action" | "from" | "to"> & {
    readonly data?: ComplaintAudit["data"];
  };
}

const conflict = (reason: string) => err(new DomainError("conflict", reason));
const invalid = (reason: string) => err(new DomainError("validation", reason));

async function lockComplaint(tx: Tx, clubId: string, id: string) {
  await tx.$queryRaw`
    SELECT id::text AS id FROM complaints
    WHERE id = ${id}::uuid AND club_id = ${clubId}::uuid FOR UPDATE`;
  return tx.complaint.findFirst({ where: { id, clubId } });
}

async function change(
  db: Db,
  reader: ComplaintReader,
  target: ComplaintTarget,
  decide: (current: LockedComplaint, tx: Tx) => Promise<Result<Change, DomainError>>,
): Promise<Result<null, DomainError>> {
  return inTransaction(db, async (tx) => {
    const row = await lockComplaint(tx, reader.clubId, target.id);
    if (row === null) {
      return err(new DomainError("not_found", "complaint.not_found"));
    }
    if (row.revision !== target.revision) {
      return conflict("complaint.stale");
    }
    const { assigneeId, firstRespondedAt } = row;
    const codes = { status: asStatus(row.status), priority: asPriority(row.priority) };
    const decided = await decide({ ...codes, assigneeId, firstRespondedAt }, tx);
    if (!decided.ok) {
      return decided;
    }
    const { data, audit } = decided.value;
    await tx.complaint.update({
      where: { id: row.id },
      data: { ...data, revision: { increment: 1 } },
      select: { id: true },
    });
    await auditComplaint(tx, {
      ...audit,
      clubId: reader.clubId,
      actor: reader.actor,
      data: { complaintId: row.id, ...audit.data },
      at: reader.now,
    });
    return ok(null);
  });
}

export interface ComplaintMove {
  readonly to: ComplaintStatus;
  readonly authorId: string;
  /** سبب داخلي يُحفظ ملاحظةً، أو null. إلزامي حين تنتهي الشكوى بلا رد مسجَّل. */
  readonly reason: string | null;
}

/**
 * الحل والإغلاق ينهيان علامة التأخر. بلا رد مسجَّل يبقيان ممكنين (رسالة مزعجة مثلًا) بسبب مكتوب: ملاحظة
 * داخلية في المعاملة نفسها، وسطر التدقيق يقول إنها انتهت بلا رد دون نص السبب.
 */
export function moveComplaint(
  db: Db,
  reader: ComplaintReader,
  target: ComplaintTarget,
  { to, authorId, reason }: ComplaintMove,
): Promise<Result<null, DomainError>> {
  return change(db, reader, target, async ({ status, firstRespondedAt }, tx) => {
    if (!canMoveComplaint(status, to)) {
      return conflict("complaint.move_not_allowed");
    }
    const unanswered = isComplaintUnanswered({ status: to, firstRespondedAt });
    if (unanswered && reason === null) {
      return invalid("complaint.reason_required");
    }
    if (reason !== null) {
      const note = { complaintId: target.id, authorId, body: reason, createdAt: reader.now };
      await tx.complaintNote.create({ data: note });
    }
    return ok({
      data: { status: to, statusChangedAt: reader.now },
      audit: {
        action: "complaint_moved",
        from: status,
        to,
        ...(unanswered ? { data: { withoutReply: true } } : {}),
      },
    });
  });
}

export function prioritizeComplaint(
  db: Db,
  reader: ComplaintReader,
  target: ComplaintTarget,
  priority: ComplaintPriority,
): Promise<Result<null, DomainError>> {
  return change(db, reader, target, (current) =>
    Promise.resolve(
      ok({
        data: { priority },
        audit: {
          action: "complaint_prioritized" as const,
          data: { priorityBefore: current.priority, priorityAfter: priority },
        },
      }),
    ),
  );
}

/** المسؤول موظف نشط في النادي يملك فتح الشكاوى، أو null لإزالته: لا تُسند إلى من لا يستطيع قراءتها. */
export function assignComplaint(
  db: Db,
  reader: ComplaintReader,
  target: ComplaintTarget,
  assigneeId: string | null,
): Promise<Result<null, DomainError>> {
  return change(db, reader, target, async (current, tx) => {
    if (assigneeId !== null) {
      const staff = await tx.staffUser.findFirst({
        where: { id: assigneeId, clubId: reader.clubId, status: "active" },
        select: { role: true },
      });
      if (staff === null || !hasPermission(staff.role, "complaints.manage")) {
        return invalid("complaint.assignee_invalid");
      }
    }
    return ok({
      data: { assigneeId },
      audit: {
        action: "complaint_assigned",
        data: { assigneeBefore: current.assigneeId, assigneeAfter: assigneeId },
      },
    });
  });
}

/** وقت أول رد على العميل، مرة واحدة: به يُقاس الالتزام بـ24 ساعة، فلا يُعاد تسجيله. */
export function recordComplaintResponse(
  db: Db,
  reader: ComplaintReader,
  target: ComplaintTarget,
): Promise<Result<null, DomainError>> {
  return change(db, reader, target, (current) =>
    Promise.resolve(
      current.firstRespondedAt === null
        ? ok({
            data: { firstRespondedAt: reader.now },
            audit: { action: "complaint_responded" as const },
          })
        : conflict("complaint.already_responded"),
    ),
  );
}

/** ملاحظة داخلية: تُلحق ولا تُعدَّل ولا تُحذف، ولا تحتاج نسخة الشكوى فلا تُرفض بسبب تعديل غيرها. */
export function addComplaintNote(
  db: Db,
  reader: ComplaintReader,
  note: { readonly complaintId: string; readonly authorId: string; readonly body: string },
): Promise<Result<null, DomainError>> {
  return inTransaction(db, async (tx) => {
    const complaint = await tx.complaint.findFirst({
      where: { id: note.complaintId, clubId: reader.clubId },
      select: { id: true },
    });
    if (complaint === null) {
      return err(new DomainError("not_found", "complaint.not_found"));
    }
    await tx.complaintNote.create({ data: { ...note, createdAt: reader.now } });
    await auditComplaint(tx, {
      clubId: reader.clubId,
      actor: reader.actor,
      action: "complaint_noted",
      data: { complaintId: complaint.id },
      at: reader.now,
    });
    return ok(null);
  });
}

export interface ComplaintAssignee {
  readonly id: string;
  readonly displayName: string;
}

export async function listComplaintAssignees(db: Db, clubId: string): Promise<ComplaintAssignee[]> {
  const staff = await db.staffUser.findMany({
    where: { clubId, status: "active" },
    orderBy: { createdAt: "asc" },
    select: { id: true, displayName: true, role: true },
  });
  return staff
    .filter(({ role }) => hasPermission(role, "complaints.manage"))
    .map(({ id, displayName }) => ({ id, displayName }));
}
