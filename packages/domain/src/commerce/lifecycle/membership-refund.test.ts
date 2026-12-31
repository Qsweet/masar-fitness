import { describe, expect, it } from "vitest";
import { membershipRefundEffect } from "./membership-refund";
import type { MembershipRecord } from "./membership-standing";
import { plainDate } from "./plain-date";

const FIRST: MembershipRecord = {
  id: "a",
  status: "active",
  startRule: "on_payment",
  orderPaidAt: new Date("2026-06-16T09:00:00Z"),
  paidOn: plainDate(2026, 6, 16),
  paidMonths: 12,
  bonusMonths: 0,
  paidDays: 0,
  startsOn: plainDate(2026, 6, 16),
  endsOn: plainDate(2027, 6, 16),
  closedOn: null,
  replacedById: null,
  orderRefunded: false,
  reversalOpen: false,
  balanceDue: false,
};
/** جدّده في 6 يوليو فنُقلت أيامه إلى `RENEWAL`. */
const CLOSED: MembershipRecord = {
  ...FIRST,
  status: "expired",
  closedOn: plainDate(2026, 7, 6),
  replacedById: "b",
};
const RENEWAL: MembershipRecord = {
  ...FIRST,
  id: "b",
  orderPaidAt: new Date("2026-07-06T09:00:00Z"),
  paidOn: plainDate(2026, 7, 6),
  paidMonths: 1,
  startsOn: plainDate(2026, 7, 6),
  endsOn: plainDate(2027, 7, 17),
};
const WAITING: MembershipRecord = {
  ...RENEWAL,
  status: "scheduled",
  startsOn: null,
  endsOn: null,
};
const TODAY = plainDate(2026, 7, 20);
const effect = (record: MembershipRecord, all: MembershipRecord[], today = TODAY) =>
  membershipRefundEffect(record, all, today);
const ALONE = { returnsUntil: null, waitingStarts: false, heldShowsActive: false };

describe("membershipRefundEffect", () => {
  it("ساري أو مجمَّد وحده: يتوقف", () => {
    expect(effect(FIRST, [FIRST])).toEqual({ own: "stops", ...ALONE });
    const frozen = { ...FIRST, status: "frozen" as const };
    expect(effect(frozen, [frozen])).toEqual({ own: "stops", ...ALONE });
  });

  it("ينتظر أول زيارة أو دوره: لا يبدأ، ولا يمس ما قبله", () => {
    const visit = { ...WAITING, startRule: "on_first_visit" as const };
    expect(effect(visit, [visit])).toEqual({ own: "never_starts", ...ALONE });
    expect(effect(WAITING, [FIRST, WAITING])).toEqual({ own: "never_starts", ...ALONE });
  });

  it("تجديد أغلق سابقه: يعود السابق إلى نهايته الأصلية، وبعد نهايته لا يعود شيء", () => {
    const all = [CLOSED, RENEWAL];
    expect(effect(RENEWAL, all)).toEqual({
      ...ALONE,
      own: "stops",
      returnsUntil: FIRST.endsOn,
    });
    expect(effect(RENEWAL, all, plainDate(2027, 6, 20))).toEqual({ own: "stops", ...ALONE });
  });

  it("السابق المغلق نفسه: أيامه في التجديد ولا تُسحب", () => {
    expect(effect(CLOSED, [CLOSED, RENEWAL])).toEqual({ own: "days_moved", ...ALONE });
  });

  it("بعده مدفوع ينتظر دوره: يبدأ مع التسجيل، إلا أن تحجزه حادثة", () => {
    expect(effect(FIRST, [FIRST, WAITING])).toEqual({
      ...ALONE,
      own: "stops",
      waitingStarts: true,
    });
    const held = { ...WAITING, reversalOpen: true };
    expect(effect(FIRST, [FIRST, held])).toEqual({ ...ALONE, own: "stops", heldShowsActive: true });
  });

  it("انتهت مدته: لا يتغير شيء", () => {
    expect(effect(FIRST, [FIRST], plainDate(2027, 6, 16))).toEqual({
      own: "already_ended",
      ...ALONE,
    });
  });
});
