import type { AdminMembershipView } from "@masar/db";
import { plainDate } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { salesAr } from "@/i18n/admin/sales-ar";
import { membershipText } from "./membership-text";

const detail = salesAr.orders.detail;
const PENDING: AdminMembershipView = {
  id: "m",
  orderId: "o",
  status: "scheduled",
  storedStatus: "scheduled",
  paidMonths: 1,
  bonusMonths: 0,
  paidDays: 0,
  carriedDays: 0,
  startsOn: null,
  endsOn: null,
  activationDue: false,
  hold: "queue",
  release: null,
  renewal: null,
  daysMoved: false,
  refund: { own: "never_starts", returnsUntil: null, waitingStarts: false, heldShowsActive: false },
};

describe("membershipText", () => {
  it.each([
    ["ساري لم تُكتب مدته", { activationDue: true, hold: null }, detail.membershipActivationDue],
    ["دوره لم يحن", {}, detail.membershipHolds.queue],
    ["مال معكوس", { activationDue: true, hold: "reversal" }, detail.membershipHolds.reversal],
    ["سابقه مجمَّد", { hold: "frozen" }, detail.membershipHolds.frozen],
  ] as const)("%s: السبب مكان التاريخين", (_label, facts, expected) => {
    expect(membershipText({ ...PENDING, ...facts }, salesAr)).toMatchObject({
      starts: expected,
      ends: expected,
    });
  });

  it("الأيام المرحَّلة تظهر مع المدة، والمكتوب يُعرض بتاريخه", () => {
    const dates = { startsOn: plainDate(2026, 7, 6), endsOn: plainDate(2026, 8, 16), hold: null };
    const text = membershipText({ ...PENDING, ...dates, carriedDays: 10 }, salesAr);
    expect(text.months).toContain("10 يوم من السابق");
    expect(text.starts).not.toBe(detail.membershipUnscheduled);
    expect(membershipText(PENDING, salesAr).months).not.toContain("السابق");
  });
});
