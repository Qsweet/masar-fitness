import { ORDER_STATUSES, type OrderStatus } from "@masar/domain";
import { describe, expect, it } from "vitest";
import {
  purchaseState,
  type PurchaseFacts,
  type PurchasePayment,
  type PurchaseState,
} from "./purchase-state";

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

function stateOf(purchase: PurchaseFacts, payment: Partial<PurchasePayment> = {}): PurchaseState {
  const open = { liveAttempt: null, hasOpenIncident: false, salesOpen: true, hasTime: true };
  return purchaseState(purchase, { ...open, ...payment }, NOW);
}

const ACCESS = { grantedAt: at(-48), expiresAt: at(48) };
const OVERDUE = facts("pending_payment", {
  order: { status: "pending_payment", expiresAt: at(-1) },
});
const LIVE = { status: "pending", deadlineAt: at(-1.1) } as const;

describe("حالة طلب يلا ستارت المعروضة (EA-063)", () => {
  it("كل حالة طلب لها عرض واحد، والمعلّق وحده يُدفع", () => {
    const shown = ORDER_STATUSES.map((status) => [status, stateOf(facts(status))]);
    expect(Object.fromEntries(shown)).toEqual({
      pending_payment: "pay",
      expired: "expired",
      cancelled: "cancelled",
      refunded: "refunded",
      paid: "inactive",
      fulfilled: "inactive",
      partially_refunded: "inactive",
    });
  });

  it("فاتت مهلته بلا محاولة: منتهٍ وإن لم يُكتب ذلك بعد", () => {
    expect(stateOf(OVERDUE)).toBe("expired");
  });

  it.each(["pending", "created", "authorized"] as const)(
    "فاتت مهلته وله محاولة حيّة (%s): نتحقق، لا «انتهت المهلة»",
    (status) => {
      expect(stateOf(OVERDUE, { liveAttempt: { ...LIVE, status } })).toBe("verifying");
    },
  );

  it.each(["pending_payment", "expired", "cancelled"] as const)(
    "%s وعليه حادثة مفتوحة: قيد المراجعة، بلا دعوة إلى طلب جديد",
    (status) => {
      expect(stateOf(facts(status), { hasOpenIncident: true })).toBe("review");
      expect(stateOf(OVERDUE, { hasOpenIncident: true })).toBe("review");
    },
  );

  it("محاولة حيّة قبل موعدها تُكمل، والبيع المغلق يتحقق بلا زر", () => {
    const liveAttempt = { status: "pending", deadlineAt: at(0.5) } as const;
    expect(stateOf(facts("pending_payment"), { liveAttempt })).toBe("resume");
    expect(stateOf(facts("pending_payment"), { liveAttempt, salesOpen: false })).toBe("verifying");
  });

  it("لا يمكن بدء الدفع: السبب بحسبه", () => {
    const pending = facts("pending_payment");
    expect(stateOf(pending, { hasTime: false })).toBe("too_late");
    expect(stateOf(pending, { salesOpen: false, hasTime: false })).toBe("sales_closed");
  });

  it.each(["paid", "fulfilled", "partially_refunded"] as const)(
    "%s: سارٍ ثم انتهت مدته",
    (status) => {
      expect(stateOf(facts(status, ACCESS))).toBe("ready");
      expect(stateOf(facts(status, { ...ACCESS, expiresAt: NOW }))).toBe("ended");
    },
  );

  it("المسترد لا يُفتح ولو بقيت مدته", () => {
    expect(stateOf(facts("refunded", ACCESS))).toBe("refunded");
  });

  it("المجمَّد سارٍ ولو مضى تاريخ نهايته المخزَّن", () => {
    const freeze = { requestedDays: 7, startedAt: at(-24), endedAt: null } as const;
    expect(stateOf(facts("fulfilled", { ...ACCESS, expiresAt: at(-1), freeze }))).toBe("ready");
  });
});
