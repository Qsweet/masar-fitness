import { describe, expect, it } from "vitest";
import {
  installmentOffer,
  installmentOfferKey,
  buildInstallmentSchedule,
  INSTALLMENT_FREQUENCIES,
  INSTALLMENT_TERMS,
  installmentTerm,
  maxInstallments,
  OWNER_INSTALLMENT_SETTINGS,
  sameInstallmentSettings,
  validateInstallmentSettings,
  type InstallmentFrequency,
  type InstallmentTerm,
} from "./index";

const HALF_YEAR = 99_900;
const YEAR = 149_900;
const INPUT = {
  firstPayment: "299",
  weeklyHalfYear: "7",
  monthlyHalfYear: "2",
  weeklyYear: "12",
  monthlyYear: "3",
  graceDays: "3",
  freezeDays: "14",
};

function amounts(totalMinor: number, term: InstallmentTerm, frequency: InstallmentFrequency) {
  return buildInstallmentSchedule(OWNER_INSTALLMENT_SETTINGS, {
    totalMinor,
    term,
    frequency,
  })?.map((payment) => [payment.dueAfterDays, payment.amountMinor]);
}

describe("buildInstallmentSchedule", () => {
  it("جداول المالك الأربعة كما اتُّفق عليها", () => {
    expect(amounts(HALF_YEAR, "halfYear", "monthly")).toEqual([
      [0, 29_900],
      [30, 35_000],
      [60, 35_000],
    ]);
    expect(amounts(YEAR, "year", "monthly")).toEqual([
      [0, 29_900],
      [30, 40_000],
      [60, 40_000],
      [90, 40_000],
    ]);
    const half = amounts(HALF_YEAR, "halfYear", "weekly");
    expect(half).toHaveLength(8);
    expect(half?.slice(1).every(([, amount]) => amount === 10_000)).toBe(true);
    expect(half?.at(-1)?.[0]).toBe(49);
    const year = amounts(YEAR, "year", "weekly");
    expect(year).toHaveLength(13);
    expect(year?.at(-1)).toEqual([84, 10_000]);
  });

  it("المجموع يساوي السعر بالهللة لأي سعر، والقسط الأخير يحمل الفرق", () => {
    for (let totalMinor = 31_100; totalMinor < 200_000; totalMinor += 1_237) {
      for (const term of INSTALLMENT_TERMS) {
        for (const frequency of INSTALLMENT_FREQUENCIES) {
          const plan = buildInstallmentSchedule(OWNER_INSTALLMENT_SETTINGS, {
            totalMinor,
            term,
            frequency,
          });
          expect(plan?.reduce((sum, payment) => sum + payment.amountMinor, 0)).toBe(totalMinor);
          expect(plan?.every((payment) => payment.amountMinor > 0)).toBe(true);
        }
      }
    }
  });

  it("لا جدول: خيار مغلق، أو سعر لا يزيد على الدفعة الأولى", () => {
    const closed = {
      ...OWNER_INSTALLMENT_SETTINGS,
      counts: { ...OWNER_INSTALLMENT_SETTINGS.counts, halfYear: { weekly: 0, monthly: 2 } },
    };
    expect(
      buildInstallmentSchedule(closed, {
        totalMinor: HALF_YEAR,
        term: "halfYear",
        frequency: "weekly",
      }),
    ).toBeNull();
    expect(amounts(29_900, "halfYear", "monthly")).toBeUndefined();
    expect(amounts(20_000, "halfYear", "monthly")).toBeUndefined();
  });

  it("لباقتي 6 أشهر وسنة وحدهما", () => {
    expect([1, 3, 6, 12, null].map(installmentTerm)).toEqual([
      null,
      null,
      "halfYear",
      "year",
      null,
    ]);
  });
});

describe("validateInstallmentSettings", () => {
  it("قيم المالك تُقبل كما هي", () => {
    const parsed = validateInstallmentSettings(INPUT);
    expect(parsed).toEqual({ ok: true, value: OWNER_INSTALLMENT_SETTINGS });
  });

  it("كل حقل خاطئ يُرفض برمزه", () => {
    const parsed = validateInstallmentSettings({
      firstPayment: "0",
      weeklyHalfYear: String(maxInstallments("halfYear", "weekly") + 1),
      monthlyHalfYear: "6",
      weeklyYear: "-1",
      monthlyYear: "",
      graceDays: "31",
      freezeDays: "س",
    });
    expect(parsed.ok ? [] : parsed.error.map((issue) => issue.field).sort()).toEqual(
      Object.keys(INPUT).sort(),
    );
  });

  it("آخر قسط قبل نهاية المدة", () => {
    expect(maxInstallments("halfYear", "monthly")).toBe(5);
    expect(maxInstallments("year", "monthly")).toBe(11);
    expect(maxInstallments("halfYear", "weekly")).toBe(25);
  });

  it("المقارنة ترى فرق أي عدد", () => {
    const parsed = validateInstallmentSettings({ ...INPUT, monthlyYear: "4" });
    expect(parsed.ok && sameInstallmentSettings(parsed.value, OWNER_INSTALLMENT_SETTINGS)).toBe(
      false,
    );
    expect(sameInstallmentSettings(OWNER_INSTALLMENT_SETTINGS, OWNER_INSTALLMENT_SETTINGS)).toBe(
      true,
    );
  });
});

describe("عرض التقسيط", () => {
  const request = { totalMinor: 149_900, term: "year", frequency: "monthly" } as const;

  it("الدفعة الأولى والأقساط ومهلتا السماح والتجميد، ومجموعه السعر", () => {
    const offer = installmentOffer(OWNER_INSTALLMENT_SETTINGS, request);
    expect(offer).toMatchObject({ firstPaymentMinor: 29_900, graceDays: 3, freezeDays: 14 });
    expect(offer?.installments.map((item) => [item.dueAfterDays, item.amountMinor])).toEqual([
      [30, 40_000],
      [60, 40_000],
      [90, 40_000],
    ]);
  });

  it("المفتاح يتغير مع أي شرط: السعر والتكرار والمهلة", () => {
    const key = (settings = OWNER_INSTALLMENT_SETTINGS, change: object = {}) => {
      const offer = installmentOffer(settings, { ...request, ...change });
      return offer === null ? null : installmentOfferKey(offer);
    };
    const keys = [
      key(),
      key(undefined, { totalMinor: 150_000 }),
      key(undefined, { frequency: "weekly" }),
      key({ ...OWNER_INSTALLMENT_SETTINGS, graceDays: 4 }),
      key({ ...OWNER_INSTALLMENT_SETTINGS, freezeDays: 15 }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(key()).toBe(keys[0]);
  });

  it("خيار مغلق ⇒ لا عرض", () => {
    expect(
      installmentOffer(OWNER_INSTALLMENT_SETTINGS, { ...request, totalMinor: 29_900 }),
    ).toBeNull();
  });
});
