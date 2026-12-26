import { DomainError, err, ok } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

/** تسجيل الاسترداد عند حدّه: الصلاحية، وشكل المدخل، وما يصل إلى القاعدة (مستبدلة هنا). */
const REDIRECT = "NEXT_REDIRECT";
const ORDER_ID = "018f4e2a-0000-7000-8000-000000000002";
const STAFF = { id: "018f4e2a-0000-7000-8000-000000000001", clubId: "club-1", role: "owner" };

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`${REDIRECT} ${path}`);
  },
}));
const requireStaff = vi.fn(() => Promise.resolve({ staff: STAFF }));
vi.mock("../guard", () => ({ requireStaff }));
const recordFullRefund = vi.fn(() => Promise.resolve(ok({ orderId: ORDER_ID })));
vi.mock("@masar/db", () => ({
  recordFullRefund,
  staffActor: (id: string) => `staff:${id}`,
}));
vi.mock("../../db", () => ({ getDb: () => ({}) }));

const { recordRefundAction } = await import("./sales-refund");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
}

const EMPTY = { error: null };

afterEach(() => {
  vi.clearAllMocks();
});

describe("recordRefundAction", () => {
  const VALID = {
    orderId: ORDER_ID,
    reference: "  RF-8841 ",
    reason: " طلب العميل ",
    confirmed: "yes",
  };

  it("مرجع وسبب وتأكيد: يسجّل باسم الموظف وناديه ويحوّل إلى الطلب بتنبيه", async () => {
    await expect(recordRefundAction(EMPTY, form(VALID))).rejects.toThrow(
      `${REDIRECT} /admin/sales/orders/${ORDER_ID}?done=order_refund_recorded`,
    );
    expect(requireStaff).toHaveBeenCalledWith("orders.settle");
    expect(recordFullRefund).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orderId: ORDER_ID,
        clubId: "club-1",
        refund: { reference: "RF-8841", reason: "طلب العميل" },
        actor: `staff:${STAFF.id}`,
      }),
    );
  });

  it("من لا يملك الصلاحية: يُرفض قبل أي كتابة", async () => {
    requireStaff.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
    await expect(recordRefundAction(EMPTY, form(VALID))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(recordFullRefund).not.toHaveBeenCalled();
  });

  it.each([
    ["بلا تأكيد", { confirmed: "" }, "refund.confirmation_required"],
    ["بلا مرجع", { reference: "  " }, "refund.reference_invalid"],
    ["بلا سبب", { reason: "" }, "refund.reason_invalid"],
    ["سبب طويل", { reason: "x".repeat(501) }, "refund.reason_invalid"],
    ["محرف NUL في المرجع", { reference: "RF\u0000 12" }, "refund.reference_invalid"],
    ["طلب ليس UUID", { orderId: "x" }, "sales.invalid_request"],
  ])("%s: يُرفض قبل القاعدة", async (_label, change, reason) => {
    const state = await recordRefundAction(EMPTY, form({ ...VALID, ...change }));
    expect(state.error).toBe(reason);
    expect(recordFullRefund).not.toHaveBeenCalled();
  });

  it("رفض القاعدة يرجع سببه للنموذج", async () => {
    recordFullRefund.mockResolvedValueOnce(
      err(new DomainError("conflict", "refund.already_recorded")) as never,
    );
    expect((await recordRefundAction(EMPTY, form(VALID))).error).toBe("refund.already_recorded");
  });
});
