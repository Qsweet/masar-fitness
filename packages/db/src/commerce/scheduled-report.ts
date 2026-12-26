/** حصر الاشتراكات المجدولة للمالك (`pnpm memberships:scheduled`). قراءة فقط، بلا اسم ولا جوال. */
import {
  comparePlainDates,
  daysBetween,
  membershipStanding,
  plainDateInZone,
  type MembershipHold,
  type MembershipRecord,
  type MembershipStanding,
  type PlainDate,
} from "@masar/domain";
import type { Db } from "../client";
import { MEMBERSHIP_RECORD_SELECT, toMembershipRecords } from "./membership-read";

/**
 * `due`: حان بدؤه ولم يُكتب. `review`: يحتاج موظفًا (`hold` سببه) ولا يكتبه العامل. `first_visit`: ينتظر
 * أول زيارة. `waiting`: دوره لم يحن.
 */
export type ScheduledState = "due" | "review" | "first_visit" | "waiting";

const HOLD_STATES = {
  first_visit: "first_visit",
  queue: "waiting",
  frozen: "review",
  reversal: "review",
  refunded: "review",
} as const satisfies Record<MembershipHold, ScheduledState>;

export interface ScheduledMembershipRow {
  readonly orderReference: string;
  readonly state: ScheduledState;
  readonly hold: MembershipHold | null;
  readonly paidOn: PlainDate;
  readonly months: number;
  /** أيام التذكرة؛ صفر لباقات الأشهر. */
  readonly days: number;
  /** أحدث نهاية لاشتراك آخر للعميل: منها بدأ الانتظار إن كانت بعد الدفع. */
  readonly previousEndsOn: PlainDate | null;
  /** أيام التأخر حتى اليوم للمستحق؛ وصفر لغيره. */
  readonly daysLate: number;
}

const ORDER_REFERENCE = { order: { select: { reference: true } } } as const;

function latestEnd(
  all: readonly MembershipRecord[],
  id: string,
  today: PlainDate,
): PlainDate | null {
  const ends = all.flatMap((item) => {
    const { endsOn } = membershipStanding(item, all, today);
    return item.id === id || item.endsOn === null || endsOn === null ? [] : [endsOn];
  });
  return ends.sort(comparePlainDates).at(-1) ?? null;
}

function lateDays(paidOn: PlainDate, previousEnd: PlainDate | null, today: PlainDate): number {
  const since =
    previousEnd === null || comparePlainDates(previousEnd, paidOn) < 0 ? paidOn : previousEnd;
  return daysBetween(since, today);
}

/** المستحق بلا مانع هو العالق؛ والمال المعكوس أو المسترد أو السابق المجمَّد يحتاج موظفًا. */
function stateOf({ activationDue, hold }: MembershipStanding): ScheduledState {
  if (hold === null) {
    return activationDue ? "due" : "waiting";
  }
  return HOLD_STATES[hold];
}

export async function reportScheduledMemberships(
  db: Db,
  now: Date,
): Promise<ScheduledMembershipRow[]> {
  const customers = await db.customer.findMany({
    where: { memberships: { some: { status: "scheduled" } } },
    select: {
      club: { select: { timezone: true } },
      memberships: {
        select: { ...MEMBERSHIP_RECORD_SELECT, orderItem: { select: ORDER_REFERENCE } },
      },
    },
    orderBy: { id: "asc" },
  });
  return customers.flatMap(({ club, memberships }) => {
    const today = plainDateInZone(now, club.timezone);
    const all = toMembershipRecords(memberships, club.timezone);
    return memberships.flatMap((row, index) => {
      const record = all[index];
      if (record?.status !== "scheduled") {
        return [];
      }
      const standing = membershipStanding(record, all, today);
      const state = stateOf(standing);
      const paidOn = plainDateInZone(record.orderPaidAt, club.timezone);
      const previousEndsOn = latestEnd(all, record.id, today);
      return [
        {
          orderReference: row.orderItem.order.reference,
          state,
          hold: standing.hold,
          paidOn,
          months: record.paidMonths + record.bonusMonths,
          days: record.paidDays,
          previousEndsOn,
          daysLate: state === "due" ? lateDays(paidOn, previousEndsOn, today) : 0,
        },
      ];
    });
  });
}
