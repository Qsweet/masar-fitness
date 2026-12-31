import { describe, expect, it } from "vitest";
import { membershipPeriod } from "./membership-period";
import {
  currentMembership,
  membershipStanding,
  type MembershipRecord,
} from "./membership-standing";
import { decideMembershipStart, type MembershipStartInput } from "./membership-start";
import { formatPlainDate, plainDate, plainDateInZone } from "./plain-date";

/** تذكرة اليوم والأسبوع (القرار 174): مدتها أيام، ولا تُغلق ولا تقصّر ولا تحل محل اشتراك حي. */
const RIYADH = "Asia/Riyadh";

const ANNUAL: MembershipRecord = {
  id: "annual",
  status: "active",
  startRule: "on_payment",
  orderPaidAt: new Date("2027-01-10T09:00:00Z"),
  paidOn: plainDate(2027, 1, 10),
  paidMonths: 12,
  bonusMonths: 0,
  paidDays: 0,
  startsOn: plainDate(2027, 1, 10),
  endsOn: plainDate(2028, 1, 10),
  closedOn: null,
  replacedById: null,
  orderRefunded: false,
  reversalOpen: false,
  balanceDue: false,
};

function pass(id: string, overrides: Partial<MembershipRecord> = {}): MembershipRecord {
  return {
    ...ANNUAL,
    id,
    status: "scheduled",
    orderPaidAt: new Date("2027-03-05T09:00:00Z"),
    paidOn: plainDate(2027, 3, 5),
    paidMonths: 0,
    paidDays: 1,
    startsOn: null,
    endsOn: null,
    ...overrides,
  };
}

function decide(input: Partial<MembershipStartInput> = {}) {
  return decideMembershipStart({
    rule: "on_payment",
    paidOn: plainDate(2027, 3, 5),
    paidMonths: 0,
    bonusMonths: 0,
    paidDays: 1,
    previous: [],
    reversalOpen: false,
    ...input,
  });
}

function dates(decision: ReturnType<typeof decide>) {
  return decision.status === "scheduled"
    ? decision.reason
    : [formatPlainDate(decision.startsOn), formatPlainDate(decision.endsOn)];
}

describe("membershipPeriod: أيام التذكرة", () => {
  it.each([
    ["يوم واحد: يبدأ اليوم وحدّه غير المشمول الغد", plainDate(2027, 3, 5), 1, "2027-03-06"],
    ["أسبوع", plainDate(2027, 3, 5), 7, "2027-03-12"],
    ["يوم في آخر الشهر يعبر إلى الشهر التالي", plainDate(2027, 1, 31), 1, "2027-02-01"],
    ["أسبوع يعبر آخر فبراير في سنة غير كبيسة", plainDate(2027, 2, 25), 7, "2027-03-04"],
    ["أسبوع يعبر 29 فبراير في سنة كبيسة", plainDate(2028, 2, 25), 7, "2028-03-03"],
    ["يوم آخر السنة", plainDate(2027, 12, 31), 1, "2028-01-01"],
  ])("%s", (_label, start, days, end) => {
    expect(formatPlainDate(membershipPeriod(start, 0, 0, 0, days).endsOn)).toBe(end);
  });

  it("باقات الأشهر كما كانت: الأيام صفر افتراضًا", () => {
    const start = plainDate(2027, 1, 31);
    expect(membershipPeriod(start, 1, 0)).toEqual(membershipPeriod(start, 1, 0, 0, 0));
    expect(formatPlainDate(membershipPeriod(start, 3, 1, 10).endsOn)).toBe("2027-06-10");
  });

  it.each([
    ["أيام مع أشهر", 1, 0, 7, "membership.mixed_term_units"],
    ["أيام مع أشهر مجانية", 0, 1, 7, "membership.mixed_term_units"],
    ["لا أشهر ولا أيام", 0, 0, 0, "membership.invalid_paid_months"],
    ["أيام سالبة", 0, 0, -1, "membership.invalid_paid_days"],
    ["أيام بكسر", 0, 0, 1.5, "membership.invalid_paid_days"],
  ])("مرفوض: %s", (_label, months, bonus, days, reason) => {
    expect(() => membershipPeriod(plainDate(2027, 3, 5), months, bonus, 0, days)).toThrow(reason);
  });
});

describe("decideMembershipStart: التذكرة", () => {
  it("بلا اشتراك سابق: تسري يوم الدفع بلا ترحيل ولا إغلاق", () => {
    const decision = decide();
    expect(dates(decision)).toEqual(["2027-03-05", "2027-03-06"]);
    expect(decision).toMatchObject({ carriedDays: 0, closes: [] });
  });

  it("أسبوع", () => {
    expect(dates(decide({ paidDays: 7 }))).toEqual(["2027-03-05", "2027-03-12"]);
  });

  it("يوم الدفع بتوقيت الرياض لا UTC: 21:00Z هو اليوم التالي في الرياض", () => {
    const paidOn = plainDateInZone(new Date("2027-03-05T21:00:00Z"), RIYADH);
    expect(dates(decide({ paidOn }))).toEqual(["2027-03-06", "2027-03-07"]);
    const before = plainDateInZone(new Date("2027-03-05T20:59:59.999Z"), RIYADH);
    expect(dates(decide({ paidOn: before }))).toEqual(["2027-03-05", "2027-03-06"]);
  });

  it.each([
    ["سنوي ساري", ANNUAL],
    ["مجمَّد", { ...ANNUAL, status: "frozen" as const }],
    [
      "تذكرة أخرى سارية",
      pass("p0", {
        status: "active",
        startsOn: plainDate(2027, 3, 5),
        endsOn: plainDate(2027, 3, 12),
        paidDays: 7,
      }),
    ],
  ])("صاحب اشتراك حي (%s): تبقى مجدولة ولا تُغلق شيئًا", (_label, previous) => {
    expect(decide({ previous: [previous] })).toEqual({
      status: "scheduled",
      reason: "pass_waits_for_membership",
    });
  });

  it("السابق انتهى يوم الدفع (ends_on حدّ غير مشمول): تسري", () => {
    const ended = { ...ANNUAL, endsOn: plainDate(2027, 3, 5) };
    expect(dates(decide({ previous: [ended] }))).toEqual(["2027-03-05", "2027-03-06"]);
  });

  it("قاعدة أول زيارة تبقى كما هي", () => {
    expect(dates(decide({ rule: "on_first_visit" }))).toBe("awaiting_first_visit");
  });

  it("باقة أشهر بعد تذكرة سارية: القاعدة 143 كما هي، تُغلق التذكرة وتحمل ما بقي منها", () => {
    const live = pass("p1", {
      status: "active",
      paidDays: 7,
      startsOn: plainDate(2027, 3, 1),
      endsOn: plainDate(2027, 3, 8),
    });
    const decision = decide({ paidMonths: 1, paidDays: 0, previous: [live] });
    expect(decision).toMatchObject({ status: "active", carriedDays: 3 });
    expect(dates(decision)).toEqual(["2027-03-05", "2027-04-08"]);
  });

  it("تذكرة بأشهر أو بلا مدة عطل بيانات", () => {
    expect(() => decide({ paidMonths: 1 })).toThrow("membership.mixed_term_units");
    expect(() => decide({ paidDays: 0 })).toThrow("membership.invalid_paid_months");
  });
});

describe("membershipStanding: تذكرة مجدولة خلف اشتراك حي", () => {
  const queued = pass("p", { paidDays: 7 });
  const all = [ANNUAL, queued];

  it("تنتظر ما دام السنوي ساريًا، والسنوي لا يتغير", () => {
    const today = plainDate(2027, 6, 1);
    expect(membershipStanding(queued, all, today)).toMatchObject({
      status: "scheduled",
      hold: "queue",
      activationDue: false,
    });
    expect(membershipStanding(ANNUAL, all, today)).toMatchObject({
      status: "active",
      endsOn: ANNUAL.endsOn,
    });
    expect(currentMembership(all, today)?.record.id).toBe("annual");
  });

  it("تستحق بأيامها كاملة يوم انتهاء السنوي", () => {
    const standing = membershipStanding(queued, all, plainDate(2028, 1, 10));
    expect(standing).toMatchObject({ status: "active", activationDue: true, hold: null });
    expect(formatPlainDate(standing.endsOn ?? ANNUAL.paidOn)).toBe("2028-01-17");
  });
});
