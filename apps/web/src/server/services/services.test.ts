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
const gaps = { value: [] as string[] | null };
const loadServiceSaleReadiness = vi.fn(() =>
  Promise.resolve(
    gaps.value === null ? null : { productId: "p", clubId: "club", gaps: gaps.value },
  ),
);
vi.mock("@masar/db", () => ({
  createOrder,
  quoteCart,
  bookServiceSlot,
  loadServiceSaleReadiness,
}));
const HOURS = { gym: {}, pool: {}, specials: [] };
const published = { settings: { "club.hours": HOURS } };
vi.mock("../content/site-content", () => ({
  getPublishedContent: () => Promise.resolve(published),
}));
const links = { value: {} as object | null };
vi.mock("../checkout/agreement", () => ({ agreementLinks: () => links.value }));

const { isServicesEnabled, requireServices } = await import("./flag");
const { getServiceQuote, placeServiceOrder } = await import("./service-order");
const { bookSlotForCustomer } = await import("./service-booking");
const { getServiceSaleGaps } = await import("./sale-gate");

const ORDER = {
  slug: "swim-14",
  couponCode: null,
  buyer: { name: "عميل", mobile: "+966500000001" },
  customerEmail: "a@example.com",
  agreement: { termsVersion: "a".repeat(64), returnsVersion: "b".repeat(64) },
  locale: "ar",
  idempotencyKey: "0190a0d0-0000-7000-8000-000000000001",
  quotedTotalMinor: 69_900,
} as unknown as Parameters<typeof placeServiceOrder>[0];
const CUSTOMER = { clubId: "club", customerId: "customer" };

afterEach(() => {
  vi.clearAllMocks();
  env.CHECKOUT_ENABLED = true;
  env.SERVICES_ENABLED = false;
  gaps.value = [];
  links.value = {};
});

describe("علم الخدمات مغلق (الافتراضي)", () => {
  it("requireServices ترجع 404", () => {
    expect(isServicesEnabled()).toBe(false);
    expect(() => {
      requireServices();
    }).toThrow(NOT_FOUND);
  });

  it("لا سعر ولا طلب ولا حجز، ولا تُلمس القاعدة", async () => {
    const results = [
      await getServiceQuote({ slug: "swim-14", couponCode: null }),
      await placeServiceOrder(ORDER),
      await bookSlotForCustomer({ ...CUSTOMER, entitlementId: "e", slotId: "s" }),
    ];
    for (const result of results) {
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.code).toBe("not_found");
    }
    for (const call of [createOrder, quoteCart, bookServiceSlot, loadServiceSaleReadiness]) {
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

  it("بوابة البيع: خدمة ناقصة لا تُسعَّر ولا تُطلب، وغير الموجودة غير متاحة", async () => {
    env.SERVICES_ENABLED = true;
    gaps.value = ["bookable_capacity"];
    for (const result of [
      await getServiceQuote({ slug: "swim-14", couponCode: null }),
      await placeServiceOrder(ORDER),
    ]) {
      expect(!result.ok && result.error.reason).toBe("service.not_ready");
    }
    gaps.value = null;
    const missing = await placeServiceOrder(ORDER);
    expect(!missing.ok && missing.error.reason).toBe("cart.product_unavailable");
    expect(createOrder).not.toHaveBeenCalled();
    expect(quoteCart).not.toHaveBeenCalled();
  });

  it("قائمة النواقص للوحة، بساعات المرفق المنشورة وحال نشر الشروط", async () => {
    gaps.value = ["terms", "rehab_licence"];
    links.value = null;
    expect(await getServiceSaleGaps("rehab-8")).toEqual(["terms", "rehab_licence"]);
    expect(loadServiceSaleReadiness).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ slug: "rehab-8", facilityHours: HOURS, termsPublished: false }),
    );
    gaps.value = null;
    expect(await getServiceSaleGaps("nothing")).toBeNull();
  });

  it("حجز العميل باسمه وحده وبالساعات المنشورة، ولا مسار إلغاء له", async () => {
    env.SERVICES_ENABLED = true;
    await bookSlotForCustomer({ ...CUSTOMER, entitlementId: "e", slotId: "s" });
    const by = { kind: "customer", customerId: "customer" };
    expect(bookServiceSlot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ entitlementId: "e", slotId: "s", by, facilityHours: HOURS }),
    );
    expect(Object.keys(await import("./service-booking"))).toEqual(["bookSlotForCustomer"]);
  });
});
