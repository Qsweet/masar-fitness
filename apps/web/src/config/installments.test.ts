import { describe, expect, it } from "vitest";
import { allowsInstallments, installmentsFor } from "./installments";

const ON = { tabby: true, tamara: true };

describe("التقسيط على 6 و12 فقط (القرار 198)", () => {
  it.each([6, 12])("%i شهرًا: يُقسَّط", (paidMonths) => {
    expect(allowsInstallments([{ paidMonths }])).toBe(true);
  });

  it.each([1, 3, null])("%s: لا يُقسَّط", (paidMonths) => {
    expect(allowsInstallments([{ paidMonths }])).toBe(false);
  });

  it("يلا ستارت بالأيام: 180 و365 وحدهما", () => {
    const days = [7, 30, 90, 180, 365];
    expect(days.filter((accessDays) => allowsInstallments([{ accessDays }]))).toEqual([180, 365]);
  });

  it("إضافة بلا مدة مع اشتراك السنة: يُقسَّط، ووحدها أو بلا سطور: لا", () => {
    expect(installmentsFor(ON, [{ paidMonths: 12 }, { paidMonths: null }])).toEqual(ON);
    expect(installmentsFor(ON, [{ paidMonths: null }])).toEqual({ tabby: false, tamara: false });
    expect(allowsInstallments([])).toBe(false);
  });

  it("القاعدة لا تُظهر مزوّدًا بلا مفاتيح", () => {
    const only = { tabby: false, tamara: true };
    expect(installmentsFor(only, [{ paidMonths: 6 }])).toEqual(only);
  });
});
