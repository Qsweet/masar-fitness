import { describe, expect, it } from "vitest";
import { isLiveMembership, membershipPeriod } from "./membership-period";
import { formatPlainDate, plainDate } from "./plain-date";

const PAID_ON = plainDate(2027, 1, 31);
const TODAY = plainDate(2027, 3, 1);

describe("membershipPeriod", () => {
  it("تضم الأشهر المجانية، وendsOn حدّ غير مشمول بقصّ آخر الشهر", () => {
    const period = membershipPeriod(PAID_ON, 3, 1);
    expect(period.startsOn).toBe(PAID_ON);
    expect(formatPlainDate(period.endsOn)).toBe("2027-05-31");
  });

  it("بلا أشهر مجانية", () => {
    expect(formatPlainDate(membershipPeriod(PAID_ON, 1, 0).endsOn)).toBe("2027-02-28");
  });

  it("الأيام المرحَّلة تُضاف بعد الأشهر، والسالب أو الكسر مرفوض", () => {
    expect(formatPlainDate(membershipPeriod(PAID_ON, 1, 0, 10).endsOn)).toBe("2027-03-10");
    for (const days of [-1, 0.5]) {
      expect(() => membershipPeriod(PAID_ON, 1, 0, days)).toThrow(
        "membership.invalid_carried_days",
      );
    }
  });

  it.each([
    [0, 0, "membership.invalid_paid_months"],
    [-1, 0, "membership.invalid_paid_months"],
    [1.5, 0, "membership.invalid_paid_months"],
    [3, -1, "membership.invalid_bonus_months"],
    [3, 0.5, "membership.invalid_bonus_months"],
  ])("أشهر غير صالحة (%s مدفوع، %s مجاني) ترمي invariant", (paid, bonus, reason) => {
    expect(() => membershipPeriod(PAID_ON, paid, bonus)).toThrow(reason);
  });
});

describe("isLiveMembership", () => {
  it.each([
    ["scheduled", null, true],
    ["frozen", plainDate(2027, 2, 1), true],
    ["active", plainDate(2027, 3, 2), true],
    ["active", TODAY, false],
    ["active", plainDate(2027, 2, 28), false],
    ["expired", plainDate(2027, 5, 1), false],
    ["cancelled", null, false],
  ] as const)("%s ينتهي %o ⇒ %s", (status, endsOn, live) => {
    expect(isLiveMembership({ status, endsOn }, TODAY)).toBe(live);
  });
});
