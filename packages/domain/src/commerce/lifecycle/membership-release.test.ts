import { describe, expect, it } from "vitest";
import { daysMovedToRenewal, membershipRelease, waitingRenewal } from "./membership-release";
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
  paidDays: 0,
  startsOn: null,
  endsOn: null,
  closedOn: null,
  replacedById: null,
  orderRefunded: false,
  reversalOpen: true,
  balanceDue: false,
};
const PREVIOUS: MembershipRecord = {
  ...HELD,
  id: "a",
  status: "active",
  orderPaidAt: new Date("2026-06-16T09:00:00Z"),
  startsOn: plainDate(2026, 6, 16),
  endsOn: plainDate(2026, 7, 16),
  reversalOpen: false,
  balanceDue: false,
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

describe("waitingRenewal", () => {
  const RENEWAL = { ...HELD, reversalOpen: false };
  const REVERSED = { ...PREVIOUS, reversalOpen: true };
  const at = (renewal: MembershipRecord, today: typeof TURN) =>
    waitingRenewal(REVERSED, [REVERSED, renewal], today);

  it("السابق ساري: ينتظر. ويوم نهايته: يبدأ، ولم يظهر ساريًا قبله", () => {
    const waits = { startsNow: false, shownFrom: null };
    expect(at(RENEWAL, plainDate(2026, 7, 15))).toEqual(waits);
    expect(at(RENEWAL, TURN)).toEqual({ startsNow: true, shownFrom: null });
  });

  it("ظهر ساريًا بلا تاريخ: من يوم حلول دوره مهما تأخر الإغلاق", () => {
    for (const today of [plainDate(2026, 7, 25), plainDate(2027, 3, 1)]) {
      expect(at(RENEWAL, today)).toEqual({ startsNow: true, shownFrom: TURN });
    }
  });

  it("الطلب نفسه محجوز ودور من بعده: حادثة أخرى عليه تبقيه محجوزًا", () => {
    const next = { ...RENEWAL, id: "c", orderPaidAt: new Date("2026-07-07T09:00:00Z") };
    const all = [PREVIOUS, HELD, next];
    const shownOut = plainDate(2026, 9, 1);
    const waits = { startsNow: false, shownFrom: null };
    expect(waitingRenewal(HELD, all, shownOut)).toEqual(waits);
    expect(waitingRenewal(HELD, all, shownOut, true)?.startsNow).toBe(true);
    expect(waitingRenewal(HELD, all, plainDate(2026, 7, 20), true)).toEqual(waits);
  });

  it("لا تجديد، أو مسترد، أو تحجزه حادثته، أو ينتظر أول زيارة: لا شيء يقال", () => {
    const later = plainDate(2026, 7, 25);
    expect(waitingRenewal(REVERSED, [REVERSED], later)).toBeNull();
    expect(at({ ...RENEWAL, orderRefunded: true }, later)).toBeNull();
    expect(at(HELD, later)).toBeNull();
    expect(at({ ...RENEWAL, startRule: "on_first_visit" }, later)).toBeNull();
  });
});

describe("daysMovedToRenewal", () => {
  const closedOn = plainDate(2026, 7, 6);
  const closed: MembershipRecord = { ...PREVIOUS, status: "expired", closedOn, replacedById: "b" };
  const renewal: MembershipRecord = {
    ...HELD,
    status: "active",
    reversalOpen: false,
    balanceDue: false,
    startsOn: closedOn,
    endsOn: plainDate(2026, 8, 16),
  };
  const moved = (record: MembershipRecord, other: MembershipRecord) =>
    daysMovedToRenewal(record, [record, other], plainDate(2026, 7, 20));

  it("أيامه الباقية في التجديد، وتعود إن استُرد التجديد", () => {
    expect(moved(closed, renewal)).toBe(true);
    expect(moved(closed, { ...renewal, orderRefunded: true })).toBe(false);
  });

  it("لم يُغلقه تجديد، أو أُغلق يوم نهايته، أو استُرد: لا أيام انتقلت", () => {
    expect(moved(PREVIOUS, renewal)).toBe(false);
    expect(moved({ ...closed, closedOn: plainDate(2026, 7, 16) }, renewal)).toBe(false);
    expect(moved({ ...closed, orderRefunded: true }, renewal)).toBe(false);
  });
});
