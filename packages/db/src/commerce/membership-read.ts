/** قراءة اشتراكات العميل بحالتها الفعلية: كل قارئ يمر من `membershipStanding` في المجال (القرار 143). */
import {
  addDays,
  comparePlainDates,
  formatPlainDate,
  membershipStandings,
  plainDateInZone,
  type IncidentKind,
  type MembershipRecord,
  type PlainDate,
  type StandingEntry,
} from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import { plainDateFromColumn } from "./load-customer";
import type { Tx } from "./transaction";

/** حال مال الطلب: مسترد كاملًا، أو عليه حادثة عكس مفتوحة. */
const ORDER_FACTS_SELECT = {
  status: true,
  paymentIncidents: {
    where: { kind: "provider_reversed" satisfies IncidentKind, resolvedAt: null },
    select: { id: true },
    take: 1,
  },
  installmentPlan: { select: { status: true } },
} as const satisfies Prisma.OrderSelect;

/** ما يلزم من الاشتراك وطلبه لحساب حالته. */
export const MEMBERSHIP_RECORD_SELECT = {
  id: true,
  status: true,
  startRule: true,
  orderPaidAt: true,
  paidMonths: true,
  bonusMonths: true,
  paidDays: true,
  startsOn: true,
  endsOn: true,
  closedOn: true,
  replacedById: true,
  paidOrder: { select: ORDER_FACTS_SELECT },
} as const satisfies Prisma.MembershipSelect;

export type MembershipRecordRow = Prisma.MembershipGetPayload<{
  select: typeof MEMBERSHIP_RECORD_SELECT;
}>;

export function dateOrNull(value: Date | null): PlainDate | null {
  return value === null ? null : plainDateFromColumn(value);
}

export function toMembershipRecord(row: MembershipRecordRow, timeZone: string): MembershipRecord {
  const plan = row.paidOrder.installmentPlan?.status;
  return {
    id: row.id,
    // مجدول جُمِّدت خطة تقسيطه لا يبدأ حتى يُسدد (القرار 220)
    status: row.status === "scheduled" && plan === "suspended" ? "frozen" : row.status,
    startRule: row.startRule,
    orderPaidAt: row.orderPaidAt,
    paidOn: plainDateInZone(row.orderPaidAt, timeZone),
    paidMonths: row.paidMonths,
    bonusMonths: row.bonusMonths,
    paidDays: row.paidDays,
    startsOn: dateOrNull(row.startsOn),
    endsOn: dateOrNull(row.endsOn),
    closedOn: dateOrNull(row.closedOn),
    replacedById: row.replacedById,
    orderRefunded: row.paidOrder.status === "refunded",
    reversalOpen: row.paidOrder.paymentIncidents.length > 0,
    balanceDue: plan === "active" || plan === "suspended",
  };
}

/** اشتراكات عميل واحد كلها: الحالة تُحسب منها معًا. */
export function toMembershipRecords(
  rows: readonly MembershipRecordRow[],
  timeZone: string,
): MembershipRecord[] {
  return rows.map((row) => toMembershipRecord(row, timeZone));
}

/** اشتراكات العميل كلها بحالتها اليوم بتوقيت ناديه، الأسبق دفعًا أولًا. لا تتوقف على عامل. */
export async function loadMembershipStandings(
  client: Db | Tx,
  customerId: string,
  now: Date,
): Promise<readonly StandingEntry[]> {
  const customer = await client.customer.findUnique({
    where: { id: customerId },
    select: {
      club: { select: { timezone: true } },
      memberships: { select: MEMBERSHIP_RECORD_SELECT },
    },
  });
  return customer === null
    ? []
    : membershipStandings(
        toMembershipRecords(customer.memberships, customer.club.timezone),
        plainDateInZone(now, customer.club.timezone),
      );
}

/**
 * هل للعميل اشتراك ساري اليوم (القرار 181)؟ التذكرة اليومية والأسبوعية لا تكفي، ولا المجدول ولا المجمَّد
 * ولا المسترد ولا ما عُكس دفعه: الحالة من `membershipStanding` نفسها.
 */
export async function hasActiveMembership(
  client: Db | Tx,
  customerId: string,
  now: Date,
): Promise<boolean> {
  const entries = await loadMembershipStandings(client, customerId, now);
  return entries.some(
    ({ record, standing }) =>
      standing.status === "active" && record.paidMonths > 0 && !record.reversalOpen,
  );
}

/** عدد اشتراكات النادي السارية التي بقي لها `days` يومًا أو أقل (رادار التجديد في اللوحة). */
export async function countExpiringMemberships(
  db: Db,
  clubId: string,
  now: Date,
  days: number,
): Promise<number> {
  const club = await db.club.findUniqueOrThrow({
    where: { id: clubId },
    select: { timezone: true },
  });
  const today = plainDateInZone(now, club.timezone);
  const horizon = addDays(today, days);
  const column = (date: PlainDate): Date => new Date(formatPlainDate(date));
  const customers = await db.customer.findMany({
    where: {
      clubId,
      memberships: { some: { endsOn: { gt: column(today), lte: column(horizon) } } },
    },
    select: { memberships: { select: MEMBERSHIP_RECORD_SELECT } },
  });
  return customers
    .flatMap((row) =>
      membershipStandings(toMembershipRecords(row.memberships, club.timezone), today),
    )
    .filter(({ standing: { status, endsOn } }) =>
      Boolean(status === "active" && endsOn && comparePlainDates(endsOn, horizon) <= 0),
    ).length;
}
