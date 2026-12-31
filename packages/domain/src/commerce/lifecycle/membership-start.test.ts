import { describe, expect, it } from "vitest";
import type { MembershipRecord } from "./membership-standing";
import { decideMembershipStart, type MembershipStartInput } from "./membership-start";
import { formatPlainDate, plainDate } from "./plain-date";

const PREVIOUS: MembershipRecord = {
  id: "a",
  status: "active",
  startRule: "on_payment",
  orderPaidAt: new Date("2027-01-15T09:00:00Z"),
  paidOn: plainDate(2027, 1, 15),
  paidMonths: 2,
  bonusMonths: 0,
  paidDays: 0,
  startsOn: plainDate(2027, 1, 15),
  endsOn: plainDate(2027, 3, 15),
  closedOn: null,
  replacedById: null,
  orderRefunded: false,
  reversalOpen: false,
  balanceDue: false,
};
const LEGACY = { ...PREVIOUS, id: "l", status: "scheduled", startsOn: null, endsOn: null } as const;

function decide(input: Partial<MembershipStartInput> = {}) {
  const decision = decideMembershipStart({
    rule: "on_payment",
    paidOn: plainDate(2027, 3, 5),
    paidMonths: 1,
    bonusMonths: 0,
    paidDays: 0,
    previous: [PREVIOUS],
    reversalOpen: false,
    ...input,
  });
  return decision.status === "scheduled"
    ? decision.reason
    : [
        formatPlainDate(decision.startsOn),
        formatPlainDate(decision.endsOn),
        decision.carriedDays,
        decision.closes.map((record) => record.id).join(),
      ];
}

describe("decideMembershipStart: التجديد من يوم الدفع بأيام السابق", () => {
  it("مثال المالك: بقي 10 أيام واشترى شهرًا ⇒ شهر و10 أيام من اليوم", () => {
    expect(decide()).toEqual(["2027-03-05", "2027-04-15", 10, "a"]);
  });

  it.each([
    ["آخر يوم داخل في السابق: بقي يوم واحد هو يوم الدفع", plainDate(2027, 3, 14), 1, "2027-04-15"],
    ["يوم ends_on: السابق انتهى، لا أيام ولا إغلاق", plainDate(2027, 3, 15), 0, "2027-04-15"],
    ["بعد النهاية بأيام", plainDate(2027, 3, 20), 0, "2027-04-20"],
    ["يوم بداية السابق نفسه: مدته كلها", plainDate(2027, 1, 15), 59, "2027-04-15"],
  ])("%s", (_label, paidOn, carried, endsOn) => {
    const closes = carried === 0 ? "" : "a";
    expect(decide({ paidOn })).toEqual([formatPlainDate(paidOn), endsOn, carried, closes]);
  });

  it("الترحيل بعد قصّ آخر الشهر: الشهر أولًا ثم الأيام", () => {
    const paidOn = plainDate(2027, 1, 31);
    expect(decide({ paidOn })).toEqual(["2027-01-31", "2027-04-12", 43, "a"]);
  });

  it("باقة مختلفة المدة: الأيام أيام على الجديدة، بأشهرها المجانية", () => {
    const input = { paidMonths: 12, bonusMonths: 1 };
    expect(decide(input)).toEqual(["2027-03-05", "2028-04-15", 10, "a"]);
  });

  it("متراكبان قديمان: يُغلق الاثنان ويُرحَّل الأبعد وحده", () => {
    const longer = { ...PREVIOUS, id: "b", endsOn: plainDate(2027, 3, 25) };
    expect(decide({ previous: [PREVIOUS, longer] })).toEqual([
      "2027-03-05",
      "2027-04-25",
      20,
      "a,b",
    ]);
  });
});

it("السابق أغلقه تجديد استُرد: أيامه المتبقية تُرحَّل إلى الشراء التالي", () => {
  const closed = { status: "expired", closedOn: plainDate(2027, 2, 1), replacedById: "r" } as const;
  const refunded = { ...PREVIOUS, id: "r", orderRefunded: true };
  const previous = [{ ...PREVIOUS, ...closed }, refunded];
  expect(decide({ previous })).toEqual(["2027-03-05", "2027-04-15", 10, "a"]);
});

describe("decideMembershipStart: ما لا يُحل محله وما ينتظر", () => {
  const plain = ["2027-03-05", "2027-04-05", 0, ""];

  it.each([
    ["لا سابق", []],
    ["السابق مسترد كاملًا", [{ ...PREVIOUS, orderRefunded: true }]],
    ["السابق أُغلق أو أُلغي", [{ ...PREVIOUS, status: "cancelled" as const }]],
    ["عالق قديم مستحق: مدته لم تبدأ، فلا تُغلق ولا تُرحَّل", [LEGACY]],
    ["ينتظر أول زيارة", [{ ...LEGACY, startRule: "on_first_visit" as const }]],
  ])("%s ⇒ بداية من يوم الدفع بلا ترحيل", (_label, previous) => {
    expect(decide({ previous })).toEqual(plain);
  });

  it("on_first_visit يبقى مجدولًا ولو كان السابق ساريًا", () => {
    expect(decide({ rule: "on_first_visit" })).toBe("awaiting_first_visit");
  });

  it("السابق مجمَّد ⇒ مجدول للمراجعة", () => {
    expect(decide({ previous: [{ ...PREVIOUS, status: "frozen" }] })).toBe("previous_frozen");
  });

  it("حادثة عكس مفتوحة على الجديد أو السابق ⇒ لا يُغلق السابق", () => {
    expect(decide({ reversalOpen: true })).toBe("payment_reversal_open");
    const previous = [{ ...PREVIOUS, reversalOpen: true }];
    expect(decide({ previous })).toBe("payment_reversal_open");
  });

  it("أشهر غير صالحة ترمي invariant ولو كان القرار مجدولًا", () => {
    expect(() => decide({ rule: "on_first_visit", paidMonths: 0 })).toThrow(
      "membership.invalid_paid_months",
    );
  });
});

describe("تجديد فوق اشتراك مقسَّط (القرار 220)", () => {
  const owing = { ...PREVIOUS, balanceDue: true };

  it("لا تنتقل إليه أيام لم تُدفع: يبقى مجدولًا حتى ينتهي السابق", () => {
    expect(decide({ previous: [owing] })).toBe("previous_balance_due");
  });

  it("سُدد كله أو انتهت مدته: تجديد عادي", () => {
    expect(decide()).toContain("a");
    expect(decide({ previous: [owing], paidOn: plainDate(2027, 4, 1) })).not.toBe(
      "previous_balance_due",
    );
  });
});
