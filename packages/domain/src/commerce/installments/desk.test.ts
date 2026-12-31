import { describe, expect, it } from "vitest";
import { plainDate } from "../lifecycle/plain-date";
import { planOutlook, rescheduleInstallments, type RescheduleRequest } from "./desk";
import type { PlanDay } from "./lifecycle";

const march = (day: number) => plainDate(2027, 3, day);

function day(today: number, overrides: Partial<PlanDay> = {}): PlanDay {
  return {
    today: march(today),
    status: "active",
    graceDays: 3,
    freezeDays: 14,
    suspendedOn: null,
    suspensionSentOn: null,
    unpaid: [
      { sequence: 1, dueOn: march(10), noticeSentOn: march(10) },
      { sequence: 2, dueOn: march(17), noticeSentOn: null },
    ],
    ...overrides,
  };
}

describe("planOutlook", () => {
  it("قبل الموعد، وفي السماح، وبعده", () => {
    expect(planOutlook(day(9))).toEqual({ stage: "upcoming", until: null });
    expect(planOutlook(day(13))).toEqual({ stage: "grace", until: march(13) });
    expect(planOutlook(day(14))).toEqual({ stage: "late", until: march(13) });
  });

  it("رابط لم يُرسل: لا مهلة تجري", () => {
    const unpaid = [{ sequence: 1, dueOn: march(10), noticeSentOn: null }];
    expect(planOutlook(day(20, { unpaid }))).toEqual({ stage: "unsent", until: null });
  });

  it("المجمَّد يُفقد بعد مدة التجميد من إرسال تنبيهه", () => {
    const frozen = { status: "suspended", suspendedOn: march(14) } as const;
    expect(planOutlook(day(15, frozen))).toEqual({ stage: "suspended", until: null });
    expect(planOutlook(day(15, { ...frozen, suspensionSentOn: march(15) })).until).toEqual(
      march(29),
    );
  });
});

describe("rescheduleInstallments", () => {
  const ask = (dueOn: number, overrides: Partial<RescheduleRequest> = {}) =>
    rescheduleInstallments(day(12), {
      sequence: 1,
      dueOn: march(dueOn),
      shiftRest: false,
      ...overrides,
    });
  const reason = (result: ReturnType<typeof ask>) => (result.ok ? null : result.error.reason);

  it("القسط وحده، أو هو وما بعده بالأيام نفسها", () => {
    expect(ask(15)).toEqual({ ok: true, value: [{ sequence: 1, dueOn: march(15) }] });
    expect(ask(20, { shiftRest: true })).toEqual({
      ok: true,
      value: [
        { sequence: 1, dueOn: march(20) },
        { sequence: 2, dueOn: march(27) },
      ],
    });
  });

  it("يُرفض: غير القسط التالي، وماضٍ، وبعيد، والموعد نفسه، وما يبلغ القسط التالي", () => {
    expect(reason(ask(15, { sequence: 2 }))).toBe("installments.not_next");
    expect(reason(ask(11))).toBe("installments.due_on_invalid");
    expect(reason(ask(12, { dueOn: plainDate(2027, 6, 1) }))).toBe("installments.due_on_invalid");
    expect(reason(ask(17))).toBe("installments.due_on_after_next");
    const early = rescheduleInstallments(day(9), {
      ...{ sequence: 1, dueOn: march(10), shiftRest: true },
    });
    expect(reason(early)).toBe("installments.due_on_same");
  });
});
