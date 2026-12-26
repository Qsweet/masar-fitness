import { DomainError } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = { CHECKOUT_ENABLED: true, SERVICES_ENABLED: true };
vi.mock("../env", () => ({ getEnv: () => env }));
vi.mock("../db", () => ({ getDb: () => ({}) }));

const NOT_FOUND = "NEXT_NOT_FOUND";
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error(NOT_FOUND);
  },
}));

const QUOTE = {
  blockers: [],
  couponError: null,
  memberPriceApplied: true,
  total: { amountMinor: 39_900, currency: "SAR" },
};
const ORDER = { orderId: "o", publicToken: "t".repeat(43), reference: "M-1" };
const PRICE_CHANGED = new DomainError("conflict", "cart.price_changed");
type Created =
  | { readonly ok: true; readonly value: typeof ORDER }
  | { readonly ok: false; readonly error: DomainError };
const CREATED: Created = { ok: true, value: ORDER };
const createOrder = vi.fn((): Promise<Created> => Promise.resolve(CREATED));
const quoteCart = vi.fn(() => Promise.resolve({ ok: true, value: QUOTE }));
const findReplayedOrder = vi.fn((): Promise<typeof ORDER | null> => Promise.resolve(null));
const TERMS = {
  category: "swimming",
  private: false,
  package: { kind: "sessions", sessions: 6 },
  sessionMinutes: 45,
  validityDays: 30,
};
const found = { terms: TERMS as object | null, gaps: [] as string[] };
const findServicePackage = vi.fn(() => Promise.resolve(found.terms));
const loadServiceSaleReadiness = vi.fn(() =>
  Promise.resolve({ productId: "p", clubId: "club", gaps: found.gaps }),
);
vi.mock("@masar/db", () => ({
  createOrder,
  quoteCart,
  findReplayedOrder,
  findServicePackage,
  loadServiceSaleReadiness,
  listPlanAddons: () => Promise.resolve([]),
}));
const HOURS = { gym: {}, pool: {}, specials: [] };
vi.mock("../content/site-content", () => ({
  getPublishedContent: () => Promise.resolve({ settings: { "club.hours": HOURS } }),
}));
const links = { value: {} as object | null };
vi.mock("../checkout/agreement", () => ({ agreementLinks: () => links.value }));
const CUSTOMER = { customerId: "customer", clubId: "club", phoneE164: "+966500000001" };
const session = { value: null as typeof CUSTOMER | null };
vi.mock("../account/session", () => ({
  readAuthenticatedCustomer: () => Promise.resolve(session.value),
}));

const { isServicesEnabled, requireServices } = await import("./flag");
const { getServiceSaleGaps } = await import("./sale-gate");
const { serviceGate } = await import("./service-order");
const { getCheckoutQuote } = await import("../checkout/quote");
const { placeOrder } = await import("../checkout/place-order");

const SLUG = "swimming-6";
const INPUT = {
  slug: SLUG,
  addonSlugs: [],
  couponCode: null,
  buyer: { name: "عميل", mobile: "+966500000001" },
  customerEmail: "a@example.com",
  agreement: null,
  locale: "ar",
  idempotencyKey: "0190a0d0-0000-7000-8000-000000000001",
  quotedTotalMinor: 39_900,
} as unknown as Parameters<typeof placeOrder>[0];
const FORM = { slug: SLUG, addonSlugs: [], couponInput: "" };

afterEach(() => {
  vi.clearAllMocks();
  env.CHECKOUT_ENABLED = true;
  env.SERVICES_ENABLED = true;
  found.terms = TERMS;
  found.gaps = [];
  links.value = {};
  session.value = null;
});

describe("علم الخدمات مغلق (الافتراضي)", () => {
  it("requireServices ترجع 404، ولا يكفي علم الخدمات والشراء مغلق", () => {
    env.CHECKOUT_ENABLED = false;
    expect(isServicesEnabled()).toBe(false);
    env.CHECKOUT_ENABLED = true;
    env.SERVICES_ENABLED = false;
    expect(() => {
      requireServices();
    }).toThrow(NOT_FOUND);
  });

  it("مسار الشراء كما كان: بلا قراءة خدمة، والطلب للاشتراك وحده", async () => {
    env.SERVICES_ENABLED = false;
    await getCheckoutQuote(FORM);
    await placeOrder(INPUT);
    expect(findServicePackage).not.toHaveBeenCalled();
    expect(loadServiceSaleReadiness).not.toHaveBeenCalled();
    expect(quoteCart).toHaveBeenCalledWith(
      expect.anything(),
      { planSlug: SLUG, addonSlugs: [], couponCode: null },
      expect.any(Date),
    );
    const [, input] = createOrder.mock.calls[0] as unknown as [unknown, object];
    expect(input).toMatchObject({ membershipOnly: true });
    expect(input).not.toHaveProperty("allowService");
  });
});

describe("بوابة الخدمة في مسار الشراء الواحد", () => {
  it("خدمة مكتملة تُسعَّر وتُطلب بإذنها، بلا قيد الاشتراك", async () => {
    const quoted = await getCheckoutQuote(FORM);
    expect(quoted.ok && quoted.value.service).toEqual(TERMS);
    expect(quoteCart).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ planSlug: SLUG, allowService: true }),
      expect.any(Date),
    );
    await placeOrder(INPUT);
    const [, input] = createOrder.mock.calls[0] as unknown as [unknown, object];
    expect(input).toMatchObject({ planSlug: SLUG, allowService: true });
    expect(input).not.toHaveProperty("membershipOnly");
  });

  it("خدمة ناقصة لا تُسعَّر ولا تُطلب", async () => {
    found.gaps = ["bookable_capacity"];
    for (const result of [await getCheckoutQuote(FORM), await placeOrder(INPUT)]) {
      expect(!result.ok && result.error.reason).toBe("service.not_ready");
    }
    expect(createOrder).not.toHaveBeenCalled();
    expect(quoteCart).not.toHaveBeenCalled();
  });

  it("ضغطة ثانية بعد أن اكتمل آخر موعد تعود إلى الطلب الذي أنشأته الأولى", async () => {
    found.gaps = ["bookable_capacity"];
    findReplayedOrder.mockResolvedValueOnce(ORDER);
    expect(await placeOrder(INPUT)).toEqual({ ok: true, value: ORDER });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it("غير الخدمة لا تمر من البوابة", async () => {
    found.terms = null;
    expect(await serviceGate("monthly")).toEqual({ kind: "none" });
    expect(loadServiceSaleReadiness).not.toHaveBeenCalled();
  });

  it("قائمة النواقص بساعات المرفق المنشورة وحال نشر الشروط", async () => {
    found.gaps = ["terms", "rehab_licence"];
    links.value = null;
    expect(await getServiceSaleGaps("rehab-8")).toEqual(["terms", "rehab_licence"]);
    expect(loadServiceSaleReadiness).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ slug: "rehab-8", facilityHours: HOURS, termsPublished: false }),
    );
  });
});

describe("سعر الأعضاء", () => {
  it("الهوية من الجلسة وحدها، في العرض وفي الطلب", async () => {
    await getCheckoutQuote(FORM);
    expect(quoteCart.mock.calls[0]).not.toContainEqual(
      expect.objectContaining({ verifiedCustomerId: expect.anything() as unknown }),
    );
    session.value = CUSTOMER;
    await getCheckoutQuote(FORM);
    expect(quoteCart).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ verifiedCustomerId: "customer" }),
      expect.any(Date),
    );
  });

  it("سعر العضو بجوال غيره: خطأ على حقل الجوال لا «تغيّر السعر»", async () => {
    session.value = CUSTOMER;
    createOrder.mockResolvedValue({ ok: false, error: PRICE_CHANGED });
    const other = { ...INPUT, buyer: { ...INPUT.buyer, mobile: "+966500000002" } } as typeof INPUT;
    const refused = await placeOrder(other);
    expect(!refused.ok && refused.error).toMatchObject({
      reason: "service.member_phone",
      field: "mobile",
    });
    const own = await placeOrder(INPUT);
    expect(!own.ok && own.error.reason).toBe("cart.price_changed");
    createOrder.mockResolvedValue(CREATED);
  });
});
