/**
 * إغلاق حادثة دفع بنتيجة وملاحظة (ENG-078، والأنواع كلها منذ القرار 213). معاملة واحدة: قفل الطلب ثم العميل، ثم القراءة، ثم
 * القرار في المجال، ثم كتابة مشروطة وسطر تدقيق. لا يكتب في الطلب ولا الدفعات. وما حان دوره من اشتراكات العميل
 * المجدولة يُفعَّل في المعاملة نفسها: اشتراك الطلب، أو تجديد بعده انتهى ما قبله.
 *
 * الحادثة نهائية بعد إغلاقها (trigger `payment_incidents_guard`)، فمن سبق كتب، ومن تأخر يُرفض.
 */
import {
  DomainError,
  decideIncidentResolution,
  err,
  formatIncidentResolution,
  incidentHoldsMembership,
  ok,
  type IncidentOutcome,
  type IncidentResolutionFacts,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { activateDueMemberships } from "../commerce/activate-memberships";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import {
  digitalAccountId,
  digitalOrderAccess,
  readDigitalAccount,
} from "../commerce/digital-account";
import { lockCustomer } from "../commerce/locks";
import { loadMembershipStandings } from "../commerce/membership-read";
import { inTransaction, type Tx } from "../commerce/transaction";
import { hasOpenServiceEntitlement } from "../services/entitlement-read";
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

interface OrderRights {
  /** صاحب اشتراك النادي على الطلب، مقفول؛ null لطلب بلا اشتراك. */
  readonly customerId: string | null;
  readonly facts: Pick<
    IncidentResolutionFacts,
    "membership" | "digitalAccessOpen" | "serviceEntitlementOpen"
  >;
}

/** مدة هذا الطلب من وصول يلا ستارت. مدة طلب آخر في الحساب نفسه ليست حقًا على هذه الدفعة. */
async function hasOpenDigitalPeriod(tx: Tx, order: LockedAdminOrder, now: Date): Promise<boolean> {
  const enrollment = await tx.digitalEnrollment.findUnique({ where: { orderId: order.id } });
  if (enrollment === null) return false;
  const account = await readDigitalAccount(tx, await digitalAccountId(tx, order.id));
  return digitalOrderAccess(account, { orderId: order.id, status: order.status }, now).open;
}

/**
 * حق العميل القائم على الطلب. الاشتراك يُقرأ تحت قفل العميل، بترتيب `markOrderPaid` (الطلب ثم العميل):
 * تجديد يُسوّى أو تفعيل يجري لا يغيّر الحالة بين القرار والكتابة.
 */
async function loadRights(tx: Tx, order: LockedAdminOrder, now: Date): Promise<OrderRights> {
  const membership = await tx.membership.findFirst({
    where: { orderId: order.id },
    select: { id: true, customerId: true },
  });
  const digitalAccessOpen = await hasOpenDigitalPeriod(tx, order, now);
  const serviceEntitlementOpen = await hasOpenServiceEntitlement(tx, order.id, now);
  const open = { digitalAccessOpen, serviceEntitlementOpen };
  if (membership === null) {
    return { customerId: null, facts: { membership: null, ...open } };
  }
  const { id: membershipId, customerId } = membership;
  await lockCustomer(tx, customerId);
  const standings = await loadMembershipStandings(tx, customerId, now);
  const own = standings.find(({ record }) => record.id === membershipId);
  if (own === undefined) {
    throw new DomainError("invariant", "incident.membership_not_read");
  }
  const status = { stored: own.record.status, current: own.standing.status };
  return { customerId, facts: { membership: status, ...open } };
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
  const rights = await loadRights(tx, order, input.now);
  const decision = decideIncidentResolution(
    {
      kind: incident.kind,
      resolved: incident.resolvedAt !== null,
      orderStatus: order.status,
      ...rights.facts,
    },
    input.outcome,
  );
  if (!decision.ok) {
    return decision;
  }
  await writeResolution(tx, order, incident, input);
  if (rights.customerId !== null && incidentHoldsMembership(incident.kind)) {
    await activateDueMemberships(tx, rights.customerId, input.now);
  }
  return ok({ orderId: order.id, incidentId: input.incidentId });
}

/** يغلق الحادثة مرة واحدة. لا يحرّك مالًا؛ وما حان دوره من اشتراكات العميل يبدأ معها. */
export async function resolvePaymentIncident(
  db: Db,
  input: ResolveIncidentInput,
): Promise<Result<ResolvedIncident, DomainError>> {
  return inTransaction(db, (tx) => resolveInTransaction(tx, input));
}
