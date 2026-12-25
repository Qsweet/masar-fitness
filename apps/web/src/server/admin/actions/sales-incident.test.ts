import { DomainError, err, ok } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

/** إغلاق حادثة الدفع عند حدّه: الصلاحية، وشكل المدخل، وما يصل إلى القاعدة (مستبدلة هنا). */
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
const resolvePaymentIncident = vi.fn(() => Promise.resolve(ok({ orderId: ORDER_ID })));
vi.mock("@masar/db", () => ({
  resolvePaymentIncident,
  staffActor: (id: string) => `staff:${id}`,
}));
vi.mock("../../db", () => ({ getDb: () => ({}) }));

const { resolveIncidentAction } = await import("./sales-incident");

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

describe("resolveIncidentAction", () => {
  const INCIDENT_ID = "018f4e2a-0000-7000-8000-0000000000d1";
  const VALID = {
    orderId: ORDER_ID,
    incidentId: INCIDENT_ID,
    outcome: "money_returned",
    note: "  أُعيد من لوحة المزوّد  ",
  };

  it("نتيجة من القائمة وملاحظة: يغلق باسم الموظف وناديه ويحوّل إلى الطلب بتنبيه", async () => {
    await expect(resolveIncidentAction(EMPTY, form(VALID))).rejects.toThrow(
      `${REDIRECT} /admin/sales/orders/${ORDER_ID}?done=incident_resolved`,
    );
    expect(requireStaff).toHaveBeenCalledWith("orders.settle");
    expect(resolvePaymentIncident).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        orderId: ORDER_ID,
        incidentId: INCIDENT_ID,
        clubId: "club-1",
        outcome: "money_returned",
        note: "أُعيد من لوحة المزوّد",
        actor: `staff:${STAFF.id}`,
      }),
    );
  });

  it("من لا يملك الصلاحية: يُرفض قبل أي كتابة", async () => {
    requireStaff.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));
    await expect(resolveIncidentAction(EMPTY, form(VALID))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(resolvePaymentIncident).not.toHaveBeenCalled();
  });

  it.each([
    ["نتيجة خارج القائمة", { outcome: "refund" }, "incident.outcome_invalid"],
    ["بلا نتيجة", { outcome: "" }, "incident.outcome_invalid"],
    ["بلا ملاحظة", { note: "   " }, "incident.note_required"],
    ["محرف NUL في الملاحظة", { note: "سند\u0000 12" }, "incident.note_control_chars"],
    ["ملاحظة طويلة", { note: "x".repeat(501) }, "incident.note_too_long"],
    ["حادثة ليست UUID", { incidentId: "1 OR 1=1" }, "sales.invalid_request"],
    ["طلب ليس UUID", { orderId: "x" }, "sales.invalid_request"],
  ])("%s: يُرفض قبل القاعدة", async (_label, change, reason) => {
    const state = await resolveIncidentAction(EMPTY, form({ ...VALID, ...change }));
    expect(state.error).toBe(reason);
    expect(resolvePaymentIncident).not.toHaveBeenCalled();
  });

  it("رفض القاعدة يرجع سببه للنموذج", async () => {
    resolvePaymentIncident.mockResolvedValueOnce(
      err(new DomainError("conflict", "incident.already_resolved")) as never,
    );
    expect((await resolveIncidentAction(EMPTY, form(VALID))).error).toBe(
      "incident.already_resolved",
    );
  });
});
