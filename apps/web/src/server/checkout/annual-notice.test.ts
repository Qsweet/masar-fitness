import type { OrderView } from "@masar/db";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** من يشتري باقة أقصر وله سنوي ساري يعرف قبل الدفع أن مزايا السنوي تتوقف (القرار 143). */
const auth = vi.fn<() => Promise<{ customerId: string } | null>>();
const flags = vi.fn<() => Promise<{ hasAnnualClub: boolean }>>();
const owner = vi.fn<() => Promise<{ customerId: string } | null>>();

vi.mock("@/server/account/session", () => ({ readAuthenticatedCustomer: auth }));
vi.mock("@/server/db", () => ({ getDb: () => ({ order: { findUnique: owner } }) }));
vi.mock("@/server/store/eligibility", () => ({
  ANNUAL_MONTHS_MIN: 12,
  loadMemberEligibilityFlags: flags,
}));

const { annualPerksNotice, quoteReplacesAnnual } = await import("./annual-notice");

const LINE = { paidMonths: 1, membershipStartRule: "on_payment" };

function order(line: object = LINE, effectiveStatus = "pending_payment"): OrderView {
  return { id: "o", effectiveStatus, items: [line] } as unknown as OrderView;
}

beforeEach(() => {
  auth.mockResolvedValue({ customerId: "c" });
  owner.mockResolvedValue({ customerId: "c" });
  flags.mockResolvedValue({ hasAnnualClub: true });
});

describe("annualPerksNotice", () => {
  it("جلسة صاحب الطلب وله سنوي ساري: تنبيه مؤكد", async () => {
    expect(await annualPerksNotice(order())).toBe("current");
  });

  it("جلسة صاحب الطلب بلا سنوي ساري: لا تنبيه", async () => {
    flags.mockResolvedValue({ hasAnnualClub: false });
    expect(await annualPerksNotice(order())).toBeNull();
  });

  it.each([
    ["بلا جلسة", null, { customerId: "c" }],
    ["جلسة عميل آخر", { customerId: "x" }, { customerId: "c" }],
  ])("%s: تنبيه شرطي ثابت لا يكشف هل للجوال اشتراك", async (_label, session, row) => {
    auth.mockResolvedValue(session);
    owner.mockResolvedValue(row);
    flags.mockClear();
    expect(await annualPerksNotice(order())).toBe("possible");
    expect(flags).not.toHaveBeenCalled();
  });

  it.each([
    ["باقة سنوية", { ...LINE, paidMonths: 12 }, "pending_payment"],
    ["منتج بلا مدة عضوية", { paidMonths: null, membershipStartRule: null }, "pending_payment"],
    [
      "من أول زيارة لا يُغلق السابق",
      { ...LINE, membershipStartRule: "on_first_visit" },
      "pending_payment",
    ],
    ["طلب مدفوع", LINE, "fulfilled"],
  ])("%s: لا تنبيه", async (_label, line, status) => {
    expect(await annualPerksNotice(order(line, status))).toBeNull();
  });
});

describe("quoteReplacesAnnual: التنبيه في صفحة الدفع قبل إنشاء الطلب", () => {
  const quote = (paidMonths: number | null, membershipStartRule: string | null) =>
    ({ lines: [{ paidMonths }, { paidMonths: null }], membershipStartRule }) as never;

  it("باقة أقصر من سنة تبدأ يوم الدفع: يُنبَّه", () => {
    expect(quoteReplacesAnnual(quote(3, "on_payment"))).toBe(true);
  });

  it("باقة سنوية، أو تبدأ من أول زيارة، أو بلا اشتراك: لا تنبيه", () => {
    expect(quoteReplacesAnnual(quote(12, "on_payment"))).toBe(false);
    expect(quoteReplacesAnnual(quote(3, "on_first_visit"))).toBe(false);
    expect(quoteReplacesAnnual(quote(null, null))).toBe(false);
  });
});
