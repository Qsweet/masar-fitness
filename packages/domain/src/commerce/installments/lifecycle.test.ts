import { describe, expect, it } from "vitest";
import { plainDate } from "../lifecycle/plain-date";
import { installmentPlanStep, isPastGrace, type PlanDay } from "./lifecycle";

const march = (day: number) => plainDate(2027, 3, day);
const DUE = march(10);

function day(today: number, overrides: Partial<PlanDay> = {}): PlanDay {
  return {
    today: march(today),
    status: "active",
    graceDays: 3,
    freezeDays: 14,
    suspendedOn: null,
    suspensionSentOn: null,
    unpaid: [
      { sequence: 1, dueOn: DUE, noticeSentOn: today > 10 ? DUE : null },
      { sequence: 2, dueOn: march(17), noticeSentOn: null },
    ],
    ...overrides,
  };
}

const kinds = (value: PlanDay) =>
  installmentPlanStep(value).notices.map(({ sequence, kind }) => `${String(sequence)}:${kind}`);

describe("installmentPlanStep", () => {
  it("لا شيء قبل الموعد، ورابط القسط يومه، وتنبيه في آخر يوم سماح", () => {
    expect(kinds(day(9))).toEqual([]);
    expect(kinds(day(10))).toEqual(["1:due"]);
    expect(kinds(day(12))).toEqual(["1:due"]);
    expect(kinds(day(13))).toEqual(["1:due", "1:grace_ending"]);
    expect(installmentPlanStep(day(13)).transition).toBeNull();
  });

  it("بعد السماح يُجمَّد بتنبيه واحد", () => {
    expect(installmentPlanStep(day(14))).toEqual({
      transition: "suspend",
      notices: [{ sequence: 1, kind: "suspended" }],
    });
  });

  it("رابط لم يُرسل أو أُرسل متأخرًا: لا تجميد قبل سماح كامل من يوم إرساله", () => {
    const unsent = [{ sequence: 1, dueOn: DUE, noticeSentOn: null }];
    expect(installmentPlanStep(day(30, { unpaid: unsent }))).toEqual({
      transition: null,
      notices: [{ sequence: 1, kind: "due" }],
    });
    const late = [{ sequence: 1, dueOn: DUE, noticeSentOn: march(20) }];
    expect(installmentPlanStep(day(23, { unpaid: late })).transition).toBeNull();
    expect(installmentPlanStep(day(24, { unpaid: late })).transition).toBe("suspend");
  });

  it("الفقدان بعد أسبوعين كاملين من التجميد وإرسال تنبيهه، لا قبلهما", () => {
    const frozen = { status: "suspended", suspendedOn: march(14) } as const;
    expect(installmentPlanStep(day(31, frozen)).transition).toBeNull();
    const told = { ...frozen, suspensionSentOn: march(14) };
    expect(installmentPlanStep(day(27, told)).transition).toBeNull();
    expect(installmentPlanStep(day(28, told))).toEqual({
      transition: "default",
      notices: [{ sequence: 1, kind: "defaulted" }],
    });
    const toldLate = { ...frozen, suspensionSentOn: march(16) };
    expect(installmentPlanStep(day(29, toldLate)).transition).toBeNull();
    expect(installmentPlanStep(day(30, toldLate)).transition).toBe("default");
  });

  it("سُدد كله: لا تنبيه ولا انتقال", () => {
    const none = { transition: null, notices: [] };
    expect(installmentPlanStep(day(30, { unpaid: [] }))).toEqual(none);
    const frozen = {
      status: "suspended",
      suspendedOn: march(1),
      suspensionSentOn: march(1),
    } as const;
    expect(installmentPlanStep(day(30, { ...frozen, unpaid: [] }))).toEqual(none);
  });

  it("بلا أيام سماح: رابط القسط وحده يوم الموعد، والتجميد في اليوم التالي", () => {
    const strict = {
      graceDays: 0,
      unpaid: [{ sequence: 1, dueOn: DUE, noticeSentOn: DUE }],
    };
    expect(kinds(day(10, strict))).toEqual(["1:due"]);
    expect(installmentPlanStep(day(11, strict)).transition).toBe("suspend");
  });
});

describe("isPastGrace", () => {
  it("قسط استحق أثناء التجميد ولم يُرسل رابطه لا يُبقي الاشتراك مجمَّدًا", () => {
    const item = { sequence: 2, dueOn: march(17), noticeSentOn: null };
    expect(isPastGrace(item, 3, march(27))).toBe(false);
    expect(isPastGrace({ ...item, noticeSentOn: march(17) }, 3, march(21))).toBe(true);
  });
});
