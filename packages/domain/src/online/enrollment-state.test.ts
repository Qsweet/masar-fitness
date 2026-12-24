import { describe, expect, it } from "vitest";
import type { OrderStatus } from "../commerce/lifecycle/order-state";
import {
  isDigitalEnrollmentActive as isActive,
  type DigitalEnrollmentAccessFacts,
} from "./enrollment-state";

const NOW = new Date("2026-12-02T12:00:00Z");
const PAST = new Date("2026-11-01T12:00:00Z");
const FUTURE = new Date("2027-01-15T12:00:00Z");

/** اشتراك بلا تجميد؛ حالات التجميد في enrollment-freeze.test.ts. */
function isDigitalEnrollmentActive(facts: Omit<DigitalEnrollmentAccessFacts, "freeze">, now: Date) {
  return isActive({ ...facts, freeze: null }, now);
}

describe("isDigitalEnrollmentActive", () => {
  it.each(["fulfilled", "paid", "partially_refunded"] as OrderStatus[])(
    "يسمح بالوصول عندما يكون الاشتراك ممنوحًا وغير منتهٍ وحالة الطلب %s",
    (orderStatus) => {
      expect(
        isDigitalEnrollmentActive({ grantedAt: PAST, expiresAt: FUTURE, orderStatus }, NOW),
      ).toBe(true);
    },
  );

  it.each(["pending_payment", "expired", "cancelled", "refunded"] as OrderStatus[])(
    "يمنع الوصول عندما تكون حالة الطلب %s",
    (orderStatus) => {
      expect(
        isDigitalEnrollmentActive({ grantedAt: PAST, expiresAt: FUTURE, orderStatus }, NOW),
      ).toBe(false);
    },
  );

  it("تبدأ الصلاحية عند لحظة المنح تمامًا", () => {
    const facts = { grantedAt: NOW, expiresAt: FUTURE, orderStatus: "paid" } as const;
    expect(isDigitalEnrollmentActive(facts, PAST)).toBe(false);
    expect(isDigitalEnrollmentActive(facts, NOW)).toBe(true);
  });

  it("يمنع الوصول إذا لم يُمنح الاشتراك أو انتهت مدته", () => {
    expect(
      isDigitalEnrollmentActive(
        { grantedAt: null, expiresAt: FUTURE, orderStatus: "fulfilled" },
        NOW,
      ),
    ).toBe(false);
    expect(
      isDigitalEnrollmentActive({ grantedAt: PAST, expiresAt: NOW, orderStatus: "fulfilled" }, NOW),
    ).toBe(false);
    expect(
      isDigitalEnrollmentActive(
        { grantedAt: PAST, expiresAt: PAST, orderStatus: "fulfilled" },
        NOW,
      ),
    ).toBe(false);
  });
});
