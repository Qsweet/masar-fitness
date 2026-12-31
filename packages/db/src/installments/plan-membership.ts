/**
 * أثر خطة التقسيط على الاشتراك (القرار 220): التجميد يوقفه بلا تمديد نهايته، والسداد يعيده، والتعثر يلغيه.
 * اشتراك أغلقه تجديد أو انتهت مدته لا يُمس. العميل مقفول.
 */
import { activateDueMemberships } from "../commerce/activate-memberships";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import type { Tx } from "../commerce/transaction";
import type { MembershipStatus } from "../generated/prisma/client";
import type { LockedPlan } from "./plan-day";

interface Change {
  readonly from: readonly MembershipStatus[];
  readonly to: MembershipStatus;
  readonly action: string;
  readonly actor?: StaffAuditActor | "system";
}

async function changeMembership(
  tx: Tx,
  { orderId, clubId }: LockedPlan,
  { from, to, action, actor = "system" }: Change,
  now: Date,
): Promise<void> {
  const membership = await tx.membership.findFirst({
    where: { orderId, status: { in: [...from] } },
    select: { id: true, status: true },
  });
  if (membership === null) {
    return;
  }
  await tx.membership.update({
    where: { id: membership.id },
    data: { status: to, updatedAt: now, ...(to === "cancelled" ? { cancelledAt: now } : {}) },
  });
  await writeAudit(tx, {
    clubId,
    entityType: "membership",
    entityId: membership.id,
    action,
    fromState: membership.status,
    toState: to,
    actor,
    data: { reason: "installments" },
    at: now,
  });
}

export async function suspendMembership(tx: Tx, plan: LockedPlan, now: Date): Promise<void> {
  await changeMembership(
    tx,
    plan,
    { from: ["active"], to: "frozen", action: "membership_frozen" },
    now,
  );
}

export async function resumeMembership(tx: Tx, plan: LockedPlan, now: Date): Promise<void> {
  await changeMembership(
    tx,
    plan,
    { from: ["frozen"], to: "active", action: "membership_resumed" },
    now,
  );
}

/** ما اشتراه العميل كاملًا وكان ينتظر هذا الاشتراك يبدأ الآن. */
export async function forfeitMembership(
  tx: Tx,
  plan: LockedPlan,
  now: Date,
  actor?: StaffAuditActor,
): Promise<void> {
  await changeMembership(
    tx,
    plan,
    {
      from: ["active", "frozen", "scheduled"],
      to: "cancelled",
      action: "membership_forfeited",
      ...(actor === undefined ? {} : { actor }),
    },
    now,
  );
  await activateDueMemberships(tx, plan.customerId, now);
}
