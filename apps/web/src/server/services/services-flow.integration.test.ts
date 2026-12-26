import { randomUUID } from "node:crypto";
import {
  buyService,
  createServiceProduct,
  createTestCoach,
  createTestSlot,
  type PaidService,
  type TestProduct,
} from "@masar/db/test-support";
import type { ServiceOfferTerms } from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  checkoutForm,
  closeCheckout,
  legalPage,
  mockCheckoutRuntime,
  openCheckout,
  publishLegal,
  REDIRECT,
  testDb,
} from "@/test/checkout-agreement-harness";

/**
 * شراء خدمة وحجزها من الإجراءين اللذين يستدعيهما المتصفح (القرار 181)، بقاعدة حقيقية ومحتوى منشور. المحاكى
 * حدود Next والجلسة. كل الأرقام قيم اختبار.
 */
mockCheckoutRuntime();
vi.doMock("@/server/env", () => ({
  getEnv: () => ({
    SITE_URL: "http://127.0.0.1:3100",
    CHECKOUT_ENABLED: true,
    CHECKOUT_PREVIEW: false,
    SERVICES_ENABLED: true,
  }),
}));
const limits = { booking: true };
vi.doMock("@/server/checkout/throttle", () => ({
  allowSubmitForMobile: () => true,
  allowSubmitFromIp: () => true,
  allowServiceBooking: () => limits.booking,
  requestIp: () => Promise.resolve("203.0.113.1"),
}));
const session = { customerId: null as string | null };
vi.doMock("@/server/account/session", () => ({
  readAuthenticatedCustomer: () =>
    Promise.resolve(
      session.customerId === null
        ? null
        : { customerId: session.customerId, clubId: "club", phoneE164: "+966500000999" },
    ),
}));

const { submitCheckout } = await import("../checkout/actions");
const { initialCheckoutState } = await import("../checkout/form-state");
const { currentAgreement } = await import("../checkout/agreement");
const { bookSlotAction } = await import("./booking-actions");
const { getMyServices, serviceAccess } = await import("./my-services");

const PRICE = 69_900;
const DAY_MS = 86_400_000;
const EXPIRED_DAYS = 40;
const SWIM: ServiceOfferTerms = {
  category: "swimming",
  package: { kind: "sessions", sessions: 2 },
  validityDays: 14,
  sessionMinutes: 60,
  private: false,
};
const FIRST_PHONE = 40;
let phones = FIRST_PHONE;
let clubId = "";
let coachId = "";
let swim: TestProduct;

/** الرابعة عصرًا في الرياض بعد هذه الأيام: داخل ساعات المسبح والحصص. */
function afternoonIn(days: number): Date {
  const day = new Date(Date.now() + days * DAY_MS).toISOString().slice(0, "YYYY-MM-DD".length);
  return new Date(`${day}T13:00:00Z`);
}

const slotIn = (days: number, capacity: number) =>
  createTestSlot(testDb(), {
    clubId,
    coachId,
    startsAt: afternoonIn(days),
    capacity,
    now: new Date(),
  });

function buy(paidAt = new Date()): Promise<PaidService> {
  phones += 1;
  return buyService(testDb(), swim, `05000000${String(phones)}`, paidAt);
}

beforeAll(async () => {
  await openCheckout();
  await publishLegal(legalPage("نص الشروط"), legalPage("نص سياسة الاسترجاع"));
  const db = testDb();
  clubId = (await db.club.findFirstOrThrow({ orderBy: { createdAt: "asc" } })).id;
  coachId = await createTestCoach(db, clubId, "swimming", new Date());
  swim = await createServiceProduct(db, clubId, PRICE, SWIM);
});
afterAll(closeCheckout);

async function serviceForm(overrides: Record<string, string> = {}) {
  const terms = await currentAgreement("ar");
  return checkoutForm(initialCheckoutState, {
    slug: swim.slug,
    quotedTotalMinor: String(PRICE),
    agreement: "yes",
    ...terms?.versions,
    ...overrides,
  });
}

const ordersBy = (idempotencyKey: string) =>
  testDb().order.findMany({
    where: { idempotencyKey },
    include: { items: true, serviceEntitlements: true },
  });

describe("شراء خدمة من صفحة الشراء الواحدة", () => {
  it("بلا موعد يُحجز: «غير متاحة الآن» ولا طلب", async () => {
    const { state, data } = await serviceForm();
    const refused = await submitCheckout(state, data);
    expect(refused.errors).toEqual({ form: "service.not_ready" });
    expect(await ordersBy(state.idempotencyKey)).toEqual([]);
  });

  it("إجمالي معبوث به: يُعرض السعر الصحيح ولا يُنشأ طلب", async () => {
    await slotIn(2, 6);
    const { state, data } = await serviceForm({ quotedTotalMinor: "100" });
    const refused = await submitCheckout(state, data);
    expect(refused).toMatchObject({ notice: "price_changed", quotedTotalMinor: PRICE });
    expect(await ordersBy(state.idempotencyKey)).toEqual([]);
  });

  it("ضغطتان معًا: طلب واحد بسعر القاعدة وحق معلّق واحد وموافقة مسجلة", async () => {
    const { state, data } = await serviceForm();
    const presses = await Promise.allSettled([
      submitCheckout(state, data),
      submitCheckout(state, data),
    ]);
    for (const press of presses) {
      expect(press.status === "rejected" && String(press.reason)).toContain(REDIRECT);
    }
    const orders = await ordersBy(state.idempotencyKey);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ totalMinor: PRICE, status: "pending_payment" });
    expect(orders[0]?.termsAcceptedAt).not.toBeNull();
    expect(orders[0]?.serviceEntitlements).toMatchObject([{ status: "pending" }]);
  });

  it("خدمة أُخفيت من البيع: لا طلب", async () => {
    const hidden = await createServiceProduct(testDb(), clubId, PRICE, SWIM);
    await testDb().product.update({
      where: { id: hidden.productId },
      data: { status: "archived" },
    });
    const { state, data } = await serviceForm({ slug: hidden.slug });
    const refused = await submitCheckout(state, data);
    expect(refused.errors.form).toBeDefined();
    expect(await ordersBy(state.idempotencyKey)).toEqual([]);
  });
});

/** وجهة الإجراء بعد الحجز. */
async function book(fields: Record<string, string>): Promise<URL> {
  const data = new FormData();
  for (const [name, value] of Object.entries({ locale: "ar", day: "2027-01-01", ...fields })) {
    data.set(name, value);
  }
  const path = await bookSlotAction(data).then(
    () => "",
    (error: unknown) => (error as Error).message.replace(`${REDIRECT} `, ""),
  );
  return new URL(path, "http://127.0.0.1");
}

async function tokenOf({ orderId }: PaidService): Promise<string> {
  return (await testDb().order.findUniqueOrThrow({ where: { id: orderId } })).publicToken;
}

const bookingsOn = (slotId: string) => testDb().serviceBooking.count({ where: { slotId } });

describe("حجز موعد", () => {
  it("ضيف دفع يحجز برمز طلبه؛ وضغطتان معًا حجز واحد", async () => {
    const owner = await buy();
    const slot = await slotIn(3, 6);
    const fields = { service: owner.entitlementId, slot, token: await tokenOf(owner) };
    const results = await Promise.all([book(fields), book(fields)]);
    for (const result of results) {
      expect(result.pathname).toBe(`/checkout/orders/${fields.token}`);
      expect(result.searchParams.get("booked")).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(await bookingsOn(slot)).toBe(1);
  });

  it("إيقاف البيع بإخفاء الباقة: لا شراء جديد، ومن دفع يرى مواعيده ويحجز (docs/SERVICES_LAUNCH.md)", async () => {
    const owner = await buy();
    const slot = await slotIn(8, 6);
    const token = await tokenOf(owner);
    const status = (value: "draft" | "active") =>
      testDb().product.update({ where: { id: swim.productId }, data: { status: value } });
    await status("draft");
    try {
      const { state, data } = await serviceForm();
      expect((await submitCheckout(state, data)).errors.form).toBeDefined();
      const mine = await getMyServices(await serviceAccess(token));
      expect(mine?.open?.slots.map((free) => free.id)).toContain(slot);
      const result = await book({ service: owner.entitlementId, slot, token });
      expect(result.searchParams.get("booked")).not.toBeNull();
      expect(await bookingsOn(slot)).toBe(1);
    } finally {
      await status("active");
    }
  });

  it("حق عميل آخر لا يُحجز: لا برمز طلب غيره ولا بجلسة غيره ولا بلا جلسة", async () => {
    const [owner, other] = [await buy(), await buy()];
    const slot = await slotIn(4, 6);
    const wanted = { service: owner.entitlementId, slot };
    const byToken = await book({ ...wanted, token: await tokenOf(other) });
    expect(byToken.searchParams.get("problem")).toBe("generic");
    session.customerId = other.customerId;
    expect((await book(wanted)).searchParams.get("problem")).toBe("generic");
    session.customerId = null;
    expect((await book(wanted)).href).toBe("http://127.0.0.1/account");
    expect(await bookingsOn(slot)).toBe(0);
    session.customerId = owner.customerId;
    expect((await book(wanted)).searchParams.get("booked")).not.toBeNull();
    session.customerId = null;
  });

  it("آخر مقعد لمشتريين معًا: واحد يحجز، والآخر «اكتمل»", async () => {
    const buyers = [await buy(), await buy()];
    const slot = await slotIn(5, 1);
    const results = await Promise.all(
      buyers.map(async (owner) =>
        book({ service: owner.entitlementId, slot, token: await tokenOf(owner) }),
      ),
    );
    expect(results.filter((result) => result.searchParams.has("booked"))).toHaveLength(1);
    expect(results.map((result) => result.searchParams.get("problem"))).toContain("slot_full");
    expect(await bookingsOn(slot)).toBe(1);
  });

  it("باقة انتهت صلاحيتها، وحد المحاولات، وحقول مصنوعة", async () => {
    const old = await buy(new Date(Date.now() - EXPIRED_DAYS * DAY_MS));
    const slot = await slotIn(6, 6);
    const fields = { service: old.entitlementId, slot, token: await tokenOf(old) };
    expect((await book(fields)).searchParams.get("problem")).toBe("entitlement_expired");
    limits.booking = false;
    expect((await book(fields)).searchParams.get("problem")).toBe("throttled");
    limits.booking = true;
    expect((await book({ ...fields, slot: "x' OR 1=1" })).pathname).toBe("/NEXT_NOT_FOUND");
    expect((await book({ ...fields, slot: randomUUID() })).searchParams.get("problem")).toBe(
      "stale",
    );
    expect(await bookingsOn(slot)).toBe(0);
  });
});
