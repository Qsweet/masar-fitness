/**
 * إغلاق حادثة دفع معكوسة بنتيجة وملاحظة (ENG-078). معاملة واحدة: قفل الطلب، ثم القراءة، ثم القرار في
 * المجال، ثم كتابة مشروطة وسطر تدقيق. لا يكتب في الطلب ولا الاشتراك ولا الدفعات.
 *
 * الحادثة نهائية بعد إغلاقها (trigger `payment_incidents_guard`)، فمن سبق كتب، ومن تأخر يُرفض.
 */
import {
  DomainError,
  decideIncidentResolution,
  err,
  formatIncidentResolution,
  ok,
  type IncidentOutcome,
  type MembershipStatus,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction, type Tx } from "../commerce/transaction";
import { lockOrderInClub, type LockedAdminOrder } from "./locks";

export const INCIDENT_RESOLVED_ACTION = "payment_incident_resolved";

export interface ResolveIncidentInput {
  readonly orderId: string;
  readonly incidentId: string;
  readonly clubId: string;
  /** رمز من القائمة المغلقة. */
  readonly outcome: IncidentOutcome;
  /** تبقى مع الحادثة ولا تدخل سجل التدقيق. */
  readonly note: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface ResolvedIncident {
  readonly orderId: string;
  readonly incidentId: string;
}

interface IncidentRow {
  readonly kind: string;
  readonly resolvedAt: Date | null;
}

async function membershipStatusOf(tx: Tx, orderId: string): Promise<MembershipStatus | null> {
  const row = await tx.membership.findFirst({ where: { orderId }, select: { status: true } });
  return row?.status ?? null;
}

async function writeResolution(
  tx: Tx,
  order: LockedAdminOrder,
  incident: IncidentRow,
  input: ResolveIncidentInput,
): Promise<void> {
  const { count } = await tx.paymentIncident.updateMany({
    where: { id: input.incidentId, orderId: order.id, resolvedAt: null },
    data: {
      resolvedAt: input.now,
      resolution: formatIncidentResolution(input),
      resolvedBy: input.actor,
    },
  });
  if (count !== 1) {
    throw new DomainError("invariant", "incident.resolution_not_recorded");
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "order",
    entityId: order.id,
    action: INCIDENT_RESOLVED_ACTION,
    fromState: null,
    toState: null,
    actor: input.actor,
    data: {
      incidentId: input.incidentId,
      incidentKind: incident.kind,
      incidentOutcome: input.outcome,
    },
    at: input.now,
  });
}

async function resolveInTransaction(
  tx: Tx,
  input: ResolveIncidentInput,
): Promise<Result<ResolvedIncident, DomainError>> {
  const order = await lockOrderInClub(tx, input.orderId, input.clubId);
  // القراءة بعد القفل: المتزامن الثاني يرى ما كتبه الأول
  const incident =
    order === undefined
      ? null
      : await tx.paymentIncident.findFirst({
          where: { id: input.incidentId, orderId: order.id },
          select: { kind: true, resolvedAt: true },
        });
  if (order === undefined || incident === null) {
    return err(new DomainError("not_found", "incident.not_found"));
  }
  const decision = decideIncidentResolution(
    {
      kind: incident.kind,
      resolved: incident.resolvedAt !== null,
      orderStatus: order.status,
      membershipStatus: await membershipStatusOf(tx, order.id),
    },
    input.outcome,
  );
  if (!decision.ok) {
    return decision;
  }
  await writeResolution(tx, order, incident, input);
  return ok({ orderId: order.id, incidentId: input.incidentId });
}

/** يغلق الحادثة مرة واحدة. لا يحرّك مالًا؛ واشتراك مجدول تحجزه الحادثة تفعّله دورة التفعيل التالية. */
export async function resolvePaymentIncident(
  db: Db,
  input: ResolveIncidentInput,
): Promise<Result<ResolvedIncident, DomainError>> {
  return inTransaction(db, (tx) => resolveInTransaction(tx, input));
}
