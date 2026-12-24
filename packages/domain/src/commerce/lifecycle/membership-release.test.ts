import { describe, expect, it } from "vitest";
import { membershipRelease } from "./membership-release";
import type { MembershipRecord } from "./membership-standing";
import { plainDate } from "./plain-date";

const HELD: MembershipRecord = {
  id: "b",
  status: "scheduled",
  startRule: "on_payment",
  orderPaidAt: new Date("2026-07-06T09:00:00Z"),
  paidOn: plainDate(2026, 7, 6),
  paidMonths: 1,
  bonusMonths: 0,
  startsOn: null,
  endsOn: null,
  closedOn: null,
  replacedById: null,
  orderRefunded: false,
  reversalOpen: true,
};
const PREVIOUS: MembershipRecord = {
  ...HELD,
  id: "a",
  status: "active",
  orderPaidAt: new Date("2026-06-16T09:00:00Z"),
  startsOn: plainDate(2026, 6, 16),
  endsOn: plainDate(2026, 7, 16),
  reversalOpen: false,
};
const ALL = [PREVIOUS, HELD];
const TURN = plainDate(2026, 7, 16);

describe("membershipRelease", () => {
  it("السابق ساري: الإغلاق لا يبدأ المدة، ولم يظهر ساريًا", () => {
    const release = membershipRelease(HELD, ALL, plainDate(2026, 7, 10));
    expect(release).toEqual({ startsNow: false, shown: null });
  });

  it("يوم حلول دوره: يبدأ، ولا أيام سابقة ظهر فيها", () => {
    expect(membershipRelease(HELD, ALL, TURN)).toEqual({ startsNow: true, shown: null });
  });

  it("ظهر ساريًا وما زال: من يوم دوره إلى اليوم", () => {
    const today = plainDate(2026, 7, 20);
    expect(membershipRelease(HELD, ALL, today)?.shown).toEqual({ from: TURN, to: today });
  });

  it("انتهت مدته المقروءة: آخر يوم داخلها، والإغلاق ما زال يبدأ مدة", () => {
    const shown = { from: TURN, to: plainDate(2026, 8, 15) };
    const release = membershipRelease(HELD, ALL, plainDate(2026, 9, 1));
    expect(release).toEqual({ startsNow: true, shown });
  });

  it("أول زيارة: لا يبدأ بالإغلاق. وغير المحجوز والمسترد: لا أثر", () => {
    const visit = { ...HELD, startRule: "on_first_visit" as const };
    expect(membershipRelease(visit, [visit], TURN)).toEqual({ startsNow: false, shown: null });
    for (const record of [
      PREVIOUS,
      { ...HELD, reversalOpen: false },
      { ...HELD, orderRefunded: true },
    ]) {
      expect(membershipRelease(record, [record], TURN)).toBeNull();
    }
  });
});
