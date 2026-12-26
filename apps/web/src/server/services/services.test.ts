import { afterEach, describe, expect, it, vi } from "vitest";

const env = { CHECKOUT_ENABLED: true, SERVICES_ENABLED: false };
vi.mock("../env", () => ({ getEnv: () => env }));
vi.mock("../db", () => ({ getDb: () => ({}) }));

const NOT_FOUND = "NEXT_NOT_FOUND";
const notFound = vi.fn(() => {
  throw new Error(NOT_FOUND);
});
vi.mock("next/navigation", () => ({ notFound }));

const OK = { ok: true, value: {} } as const;
const createOrder = vi.fn(() => Promise.resolve(OK));
const quoteCart = vi.fn(() => Promise.resolve(OK));
const bookServiceSlot = vi.fn(() => Promise.resolve(OK));
const cancelServiceBooking = vi.fn(() => Promise.resolve(OK));
vi.mock("@masar/db", () => ({ createOrder, quoteCart, bookServiceSlot, cancelServiceBooking }));

const { isServicesEnabled, requireServices } = await import("./flag");
const { getServiceQuote, placeServiceOrder } = await import("./service-order");
const { bookSlotForCustomer, cancelBookingForCustomer } = await import("./service-booking");

const ORDER = {
  slug: "swim-14",
  couponCode: null,
  buyer: { name: "عميل", mobile: "+966500000001" },
  customerEmail: "a@example.com",
  agreement: null,
  locale: "ar",
  idempotencyKey: "0190a0d0-0000-7000-8000-000000000001",
  quotedTotalMinor: 69_900,
} as unknown as Parameters<typeof placeServiceOrder>[0];
const CUSTOMER = { clubId: "club", customerId: "customer" };

afterEach(() => {
  vi.clearAllMocks();
  env.CHECKOUT_ENABLED = true;
  env.SERVICES_ENABLED = false;
});

describe("علم الخدمات مغلق (الافتراضي)", () => {
  it("requireServices ترجع 404", () => {
    expect(isServicesEnabled()).toBe(false);
    expect(() => {
      requireServices();
    }).toThrow(NOT_FOUND);
  });

  it("لا سعر ولا طلب ولا حجز ولا إلغاء، ولا تُلمس القاعدة", async () => {
    const results = [
      await getServiceQuote({ slug: "swim-14", couponCode: null }),
      await placeServiceOrder(ORDER),
      await bookSlotForCustomer({ ...CUSTOMER, entitlementId: "e", slotId: "s" }),
      await cancelBookingForCustomer({ ...CUSTOMER, bookingId: "b" }),
    ];
    for (const result of results) {
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.code).toBe("not_found");
    }
    for (const call of [createOrder, quoteCart, bookServiceSlot, cancelServiceBooking]) {
      expect(call).not.toHaveBeenCalled();
    }
  });

  it("علم الخدمات وحده لا يكفي والشراء مغلق", () => {
    env.SERVICES_ENABLED = true;
    env.CHECKOUT_ENABLED = false;
    expect(isServicesEnabled()).toBe(false);
  });
});

describe("علم الخدمات مفتوح", () => {
  it("الطلب والسعر يمرّران allowService، وبلا إضافات", async () => {
    env.SERVICES_ENABLED = true;
    expect(() => {
      requireServices();
    }).not.toThrow();
    await getServiceQuote({ slug: "swim-14", couponCode: null });
    await placeServiceOrder(ORDER);
    expect(quoteCart).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ planSlug: "swim-14", addonSlugs: [], allowService: true }),
      expect.any(Date),
    );
    expect(createOrder).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ planSlug: "swim-14", addonSlugs: [], allowService: true }),
    );
  });

  it("حجز العميل وإلغاؤه باسمه وحده", async () => {
    env.SERVICES_ENABLED = true;
    await bookSlotForCustomer({ ...CUSTOMER, entitlementId: "e", slotId: "s" });
    await cancelBookingForCustomer({ ...CUSTOMER, bookingId: "b" });
    const by = { kind: "customer", customerId: "customer" };
    expect(bookServiceSlot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ entitlementId: "e", slotId: "s", by }),
    );
    expect(cancelServiceBooking).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ bookingId: "b", by }),
    );
  });
});
