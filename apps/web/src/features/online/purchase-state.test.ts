import { ORDER_STATUSES, type OrderStatus } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { purchaseState, type PurchaseFacts, type PurchaseState } from "./purchase-state";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);

function facts(status: OrderStatus, over: Partial<PurchaseFacts> = {}): PurchaseFacts {
  return {
    grantedAt: null,
    expiresAt: null,
    freeze: null,
    order: { status, expiresAt: at(1) },
    ...over,
  };
}

const ACCESS = { grantedAt: at(-48), expiresAt: at(48) };

describe("حالة طلب يلا ستارت المعروضة (EA-063)", () => {
  const unpaid: Readonly<Partial<Record<OrderStatus, PurchaseState>>> = {
    pending_payment: "pending",
    expired: "expired",
    cancelled: "cancelled",
    refunded: "refunded",
  };

  it("كل حالة طلب لها عرض واحد، والمعلّق وحده يُدفع", () => {
    const shown = ORDER_STATUSES.map((status) => [status, purchaseState(facts(status), NOW)]);
    expect(Object.fromEntries(shown)).toEqual({
      ...unpaid,
      paid: "inactive",
      fulfilled: "inactive",
      partially_refunded: "inactive",
    });
    expect(shown.filter(([, state]) => state === "pending")).toEqual([
      ["pending_payment", "pending"],
    ]);
  });

  it("معلّق بلغ مهلته منتهٍ وإن لم يُكتب ذلك بعد", () => {
    const order = { status: "pending_payment", expiresAt: NOW } as const;
    expect(purchaseState(facts("pending_payment", { order }), NOW)).toBe("expired");
  });

  it.each(["paid", "fulfilled", "partially_refunded"] as const)(
    "%s: سارٍ ثم انتهت مدته",
    (status) => {
      expect(purchaseState(facts(status, ACCESS), NOW)).toBe("ready");
      expect(purchaseState(facts(status, { ...ACCESS, expiresAt: NOW }), NOW)).toBe("ended");
    },
  );

  it("المسترد لا يُفتح ولو بقيت مدته", () => {
    expect(purchaseState(facts("refunded", ACCESS), NOW)).toBe("refunded");
  });

  it("المجمَّد سارٍ ولو مضى تاريخ نهايته المخزَّن", () => {
    const freeze = { requestedDays: 7, startedAt: at(-24), endedAt: null } as const;
    const frozen = facts("fulfilled", { ...ACCESS, expiresAt: at(-1), freeze });
    expect(purchaseState(frozen, NOW)).toBe("ready");
  });
});
