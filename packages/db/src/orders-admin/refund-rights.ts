/**
 * ما يسقط من حق العميل حين يُسجَّل استرداد طلبه كاملًا (القرار 214)، داخل معاملة التسجيل والطلب مقفول:
 * غير المستهلك من مدة يلا ستارت لهذا الطلب وحده، أو اشتراك النادي، أو باقة الخدمة وحجوزاتها القادمة.
 */
import {
  DomainError,
  membershipRefundEffect,
  plainDateInZone,
  remainingDigitalMs,
  unusedDigitalMs,
  type RefundableKind,
} from "@masar/domain";
import { activateDueMemberships } from "../commerce/activate-memberships";
import type { AuditEntry, StaffAuditActor } from "../commerce/audit";
import { lockDigitalAccount, readDigitalAccount } from "../commerce/digital-account";
import { settleFreeze } from "../commerce/digital-renewal";
import { lockCustomer } from "../commerce/locks";
import { MEMBERSHIP_RECORD_SELECT, toMembershipRecords } from "../commerce/membership-read";
import { abort, type Tx } from "../commerce/transaction";
import { closeEntitlementIn } from "../services/close-entitlement";

const MS_PER_DAY = 86_400_000;

export interface RefundTarget {
  readonly orderId: string;
  readonly clubId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export interface WithdrawnRights {
  readonly removedMs: number;
  readonly cancelledBookings: number;
  /** ما يدخل سطر التدقيق: معرّفات ورموز وأعداد. */
  readonly data: AuditEntry["data"];
}

/** يكتب صف الاسترداد وحالة الطلب. يُنادى مرة بعد أقفال الحق وقبل ما يقرأ الطلب مستردًا. */
type WriteRefund = () => Promise<void>;

/** يُسقط من نهاية الحساب ما لم يُستهلك من مدة الطلب. الحساب مقفول. */
async function cutPeriod(tx: Tx, orderId: string, accountId: string, now: Date): Promise<number> {
  await settleFreeze(tx, accountId, now, false);
  const { grantedAt, expiresAt, freeze, periods } = await readDigitalAccount(tx, accountId);
  if (grantedAt === null || expiresAt === null) {
    throw new DomainError("invariant", "refund.not_granted");
  }
  const remaining = remainingDigitalMs({ expiresAt, freeze }, now);
  // القاعدة تشترط نهاية بعد البداية، ولو سُجل الاسترداد لحظة الدفع
  const most = expiresAt.getTime() - grantedAt.getTime() - 1;
  const removedMs = Math.min(unusedDigitalMs(periods, orderId, remaining, now), most);
  // الترتيب لازم: محفّز الاشتراك لا يقبل النهاية الجديدة إلا بعد أن يرى ما سقط
  await tx.digitalPeriodRefund.create({
    data: { orderId, accountOrderId: accountId, removedMs, refundedAt: now },
  });
  await tx.digitalEnrollment.update({
    where: { orderId: accountId },
    data: { expiresAt: new Date(expiresAt.getTime() - removedMs) },
  });
  return removedMs;
}

async function withdrawDigital(
  tx: Tx,
  { orderId, now }: RefundTarget,
  write: WriteRefund,
): Promise<WithdrawnRights> {
  const accountId = await lockDigitalAccount(tx, orderId);
  await write();
  const removedMs = await cutPeriod(tx, orderId, accountId, now);
  const data = { accountOrderId: accountId, removedDays: Math.ceil(removedMs / MS_PER_DAY) };
  return { removedMs, cancelledBookings: 0, data };
}

/**
 * الاشتراك يسقط بالاشتقاق من حالة الطلب (`membershipStanding`) ولا يُكتب فيه. وما حان دوره بعده من اشتراكات
 * العميل يُفعَّل هنا فلا ينتظر العامل. القفل قبل القراءة: تجديد يُسوّى الآن إما سبق فنقل الأيام، أو تأخر فلا ينقلها.
 */
async function withdrawMembership(
  tx: Tx,
  { orderId, clubId, now }: RefundTarget,
  write: WriteRefund,
): Promise<WithdrawnRights> {
  const membership = await tx.membership.findFirst({
    where: { orderId },
    select: { id: true, customerId: true },
  });
  if (membership === null) {
    throw new DomainError("invariant", "refund.membership_missing");
  }
  const { id, customerId } = membership;
  await lockCustomer(tx, customerId);
  const { timezone } = await tx.club.findUniqueOrThrow({
    where: { id: clubId },
    select: { timezone: true },
  });
  const rows = await tx.membership.findMany({
    where: { customerId },
    select: MEMBERSHIP_RECORD_SELECT,
  });
  const all = toMembershipRecords(rows, timezone);
  const own = all.find((record) => record.id === id);
  if (own === undefined) {
    throw new DomainError("invariant", "refund.membership_missing");
  }
  const effect = membershipRefundEffect(own, all, plainDateInZone(now, timezone));
  await write();
  await activateDueMemberships(tx, customerId, now);
  const data = { membershipId: id, refundEffect: effect.own };
  return { removedMs: 0, cancelledBookings: 0, data };
}

async function withdrawService(
  tx: Tx,
  target: RefundTarget,
  write: WriteRefund,
): Promise<WithdrawnRights> {
  const closed = await closeEntitlementIn(tx, { ...target, reason: "refunded" });
  if (!closed.ok) {
    return abort(closed.error);
  }
  await write();
  const { entitlementId, cancelledBookings } = closed.value;
  return { removedMs: 0, cancelledBookings, data: { entitlementId, cancelledBookings } };
}

const WITHDRAW = {
  digital_program: withdrawDigital,
  membership: withdrawMembership,
  service: withdrawService,
} as const satisfies Readonly<Record<RefundableKind, typeof withdrawDigital>>;

export function withdrawRights(
  tx: Tx,
  kind: RefundableKind,
  target: RefundTarget,
  write: WriteRefund,
): Promise<WithdrawnRights> {
  return WITHDRAW[kind](tx, target, write);
}
