import { DomainError } from "../../errors";
import { effectiveMembershipStatus, type MembershipStatus } from "./membership-state";
import { addDays, addMonthsClamped, type PlainDate } from "./plain-date";

/** قاعدة بدء الاشتراك كما تُختم على سطر الطلب (enum القاعدة `membership_start_rule`). */
export const MEMBERSHIP_START_RULES = ["on_payment", "on_first_visit"] as const;

export type MembershipStartRule = (typeof MEMBERSHIP_START_RULES)[number];

export interface MembershipPeriod {
  readonly startsOn: PlainDate;
  /** حدّ غير مشمول: آخر يوم في الاشتراك هو اليوم السابق له. */
  readonly endsOn: PlainDate;
}

/** مدة الاشتراك: الأشهر المدفوعة والمجانية معًا، ثم الأيام المرحَّلة من السابق (القرار 143). */
export function membershipPeriod(
  startsOn: PlainDate,
  paidMonths: number,
  bonusMonths: number,
  carriedDays = 0,
): MembershipPeriod {
  if (!Number.isSafeInteger(paidMonths) || paidMonths <= 0) {
    throw new DomainError("invariant", "membership.invalid_paid_months");
  }
  if (!Number.isSafeInteger(bonusMonths) || bonusMonths < 0) {
    throw new DomainError("invariant", "membership.invalid_bonus_months");
  }
  if (!Number.isSafeInteger(carriedDays) || carriedDays < 0) {
    throw new DomainError("invariant", "membership.invalid_carried_days");
  }
  const monthsEnd = addMonthsClamped(startsOn, paidMonths + bonusMonths);
  return { startsOn, endsOn: addDays(monthsEnd, carriedDays) };
}

const LIVE_STATUSES: readonly MembershipStatus[] = ["scheduled", "active", "frozen"];

/** «اشتراك حي»: مجدول أو مجمَّد، أو نشط ولم يبلغ `endsOn`. */
export function isLiveMembership(
  membership: { readonly status: MembershipStatus; readonly endsOn: PlainDate | null },
  today: PlainDate,
): boolean {
  return LIVE_STATUSES.includes(
    effectiveMembershipStatus(membership.status, membership.endsOn, today),
  );
}
