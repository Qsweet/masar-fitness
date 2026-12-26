/**
 * الخطوة 5 من `markOrderPaid`: اشتراك سطر الاشتراك المختوم. التجديد يبدأ يوم الدفع بأيام السابق
 * المتبقية، ويُغلق السابق في المعاملة نفسها (القرار 143). قفل صف العميل يسلسل الفحص، فلا يُفعَّل اشتراكان
 * متراكبان لطلبين مدفوعين متزامنين.
 */
import { randomUUID } from "node:crypto";
import {
  DomainError,
  comparePlainDates,
  decideMembershipStart,
  formatPlainDate,
  nextMembershipStatus,
  plainDateInZone,
  type IncidentKind,
  type MembershipRecord,
  type MembershipStartDecision,
  type PlainDate,
} from "@masar/domain";
import { writeAudit } from "./audit";
import { lockCustomer } from "./locks";
import { MEMBERSHIP_RECORD_SELECT, toMembershipRecords } from "./membership-read";
import type { Tx } from "./transaction";

export interface PaidOrderRef {
  readonly id: string;
  readonly club_id: string;
  readonly customer_id: string;
}

async function findMembershipItem(tx: Tx, orderId: string) {
  const item = await tx.orderItem.findFirst({
    where: { orderId, kind: "membership" },
    select: {
      id: true,
      durationMonths: true,
      durationDays: true,
      bonusMonths: true,
      membershipStartRule: true,
    },
  });
  if (item === null) {
    return undefined;
  }
  const { durationMonths, durationDays, membershipStartRule: startRule } = item;
  // CHECK السطر يضمن مدة واحدة (أشهر أو أيام) والقاعدة لسطر الاشتراك؛ غيابها عطل بيانات
  if ((durationMonths === null) === (durationDays === null) || startRule === null) {
    throw new DomainError("invariant", "order_item.membership_terms_missing");
  }
  const { id, bonusMonths } = item;
  return {
    id,
    bonusMonths,
    paidMonths: durationMonths ?? 0,
    paidDays: durationDays ?? 0,
    startRule,
  };
}

interface PaymentDay {
  readonly paidOn: PlainDate;
  readonly timeZone: string;
}

type MembershipItem = NonNullable<Awaited<ReturnType<typeof findMembershipItem>>>;

async function decide(
  tx: Tx,
  order: PaidOrderRef,
  item: MembershipItem,
  { paidOn, timeZone }: PaymentDay,
): Promise<MembershipStartDecision> {
  const previous = await tx.membership.findMany({
    where: { customerId: order.customer_id },
    select: MEMBERSHIP_RECORD_SELECT,
  });
  const kind: IncidentKind = "provider_reversed";
  const reversal = await tx.paymentIncident.findFirst({
    where: { orderId: order.id, kind, resolvedAt: null },
    select: { id: true },
  });
  return decideMembershipStart({
    rule: item.startRule,
    paidOn,
    paidMonths: item.paidMonths,
    bonusMonths: item.bonusMonths,
    paidDays: item.paidDays,
    previous: toMembershipRecords(previous, timeZone),
    reversalOpen: reversal !== null,
  });
}

async function paymentDay(tx: Tx, clubId: string, now: Date): Promise<PaymentDay> {
  const club = await tx.club.findUniqueOrThrow({
    where: { id: clubId },
    select: { timezone: true },
  });
  return { paidOn: plainDateInZone(now, club.timezone), timeZone: club.timezone };
}

interface Closing {
  readonly order: PaidOrderRef;
  readonly renewalId: string;
  readonly paidOn: PlainDate;
  readonly now: Date;
}

/** يوم الإغلاق: يوم الدفع، ولا يسبق بداية السابق ولا إغلاقًا قبله ولو تأخرت ساعة الدفع عنهما. */
function closingDay({ startsOn, closedOn }: MembershipRecord, paidOn: PlainDate): PlainDate {
  return [startsOn, closedOn].reduce<PlainDate>(
    (day, bound) => (bound !== null && comparePlainDates(bound, day) > 0 ? bound : day),
    paidOn,
  );
}

/**
 * يغلق السابق يوم الدفع: `expired` نهائية، و`ends_on` المختوم يبقى، ومعه يوم الإغلاق ومن حل محله. ومن
 * أغلقه تجديد استُرد يُغلق من جديد بهذا.
 */
async function closePrevious(tx: Tx, record: MembershipRecord, closing: Closing): Promise<void> {
  const { order, renewalId, paidOn, now } = closing;
  const from = record.closedOn === null ? record.status : "active";
  const next = nextMembershipStatus(from, "renewed");
  if (!next.ok) {
    throw next.error;
  }
  const closedOn = formatPlainDate(closingDay(record, paidOn));
  const changed = await tx.$executeRaw`
    UPDATE memberships SET status = ${next.value}::membership_status, closed_on = ${closedOn}::date,
      replaced_by_id = ${renewalId}::uuid, updated_at = ${now}
    WHERE id = ${record.id}::uuid AND status = ${record.status}::membership_status`;
  if (changed !== 1) {
    throw new DomainError("invariant", "membership.close_not_written");
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "membership",
    entityId: record.id,
    action: "membership_closed_by_renewal",
    fromState: from,
    toState: next.value,
    actor: "system",
    data: {
      closedOn,
      endsOn: record.endsOn === null ? null : formatPlainDate(record.endsOn),
      renewalId,
      orderId: order.id,
    },
    at: now,
  });
}

/** ما يُكتب من القرار: التواريخ نصوص YYYY-MM-DD، وفارغة للمجدول. */
function periodColumns(decision: MembershipStartDecision) {
  return decision.status === "active"
    ? {
        startsOn: formatPlainDate(decision.startsOn),
        endsOn: formatPlainDate(decision.endsOn),
        carriedDays: decision.carriedDays,
        reason: null,
      }
    : { startsOn: null, endsOn: null, carriedDays: 0, reason: decision.reason };
}

/** ينشئ اشتراك الطلب إن كان فيه سطر اشتراك، ويغلق ما حل محله، ويرجع معرّفه أو null. */
export async function createMembershipForOrder(
  tx: Tx,
  order: PaidOrderRef,
  now: Date,
): Promise<string | null> {
  const item = await findMembershipItem(tx, order.id);
  if (item === undefined) {
    return null;
  }
  await lockCustomer(tx, order.customer_id);
  const day = await paymentDay(tx, order.club_id, now);
  const decision = await decide(tx, order, item, day);
  const { startsOn, endsOn, carriedDays, reason } = periodColumns(decision);
  const id = randomUUID();
  await tx.$executeRaw`
    INSERT INTO memberships (id, club_id, customer_id, order_id, order_item_id, order_paid_at,
      paid_months, bonus_months, paid_days, start_rule, status, starts_on, ends_on, carried_days,
      created_at, updated_at)
    VALUES (${id}::uuid, ${order.club_id}::uuid, ${order.customer_id}::uuid, ${order.id}::uuid,
      ${item.id}::uuid, ${now}, ${item.paidMonths}, ${item.bonusMonths}, ${item.paidDays},
      ${item.startRule}::membership_start_rule, ${decision.status}::membership_status,
      ${startsOn}::date, ${endsOn}::date, ${carriedDays}, ${now}, ${now})`;
  // بعد الإدراج لأن السابق يشير إلى التجديد بمفتاح أجنبي
  for (const record of decision.status === "active" ? decision.closes : []) {
    await closePrevious(tx, record, { order, renewalId: id, paidOn: day.paidOn, now });
  }
  await writeAudit(tx, {
    clubId: order.club_id,
    entityType: "membership",
    entityId: id,
    action: "membership_created",
    fromState: null,
    toState: decision.status,
    actor: "system",
    data: { orderId: order.id, startsOn, endsOn, carriedDays, reason },
    at: now,
  });
  return id;
}
