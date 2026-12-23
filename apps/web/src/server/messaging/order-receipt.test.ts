import { beforeEach, describe, expect, it, vi } from "vitest";

/** رابط الإيصال من `SITE_URL` وحده (مصدر الحقيقة)، لا من نطاق ثابت في الكود. */
const SITE_URL = "https://shop.example.test";
const ORDER = {
  id: "order-1",
  clubId: "club-1",
  status: "paid",
  reference: "MA-000123",
  publicToken: "public-token-abc",
  customerName: "سارة",
  customerPhoneE164: "+966512345678",
  totalMinor: 149_900,
  locale: "ar",
  items: [{ kind: "membership" }, { kind: "addon" }],
};

let yallaDomain: string | null = null;
vi.mock("@/server/env", () => ({
  getEnv: () => ({ SITE_URL, YALLA_START_DOMAIN: yallaDomain }),
}));
const findOrder = vi.fn((): Promise<unknown> => Promise.resolve(ORDER));
const findAudit = vi.fn((): Promise<unknown> => Promise.resolve(null));
type CreateAudit = (args: { readonly data: Record<string, unknown> }) => Promise<unknown>;
const createAudit = vi.fn<CreateAudit>(() => Promise.resolve({}));
const claim = vi.fn(() => Promise.resolve([{ claimed: true }]));
const logError = vi.fn();
vi.mock("@/server/logger", () => ({ logger: { error: logError } }));
vi.mock("@/server/db", () => {
  const tx = { $queryRaw: claim, auditLog: { findFirst: findAudit, create: createAudit } };
  return {
    getDb: () => ({
      order: { findUnique: findOrder },
      $transaction: (work: (client: typeof tx) => Promise<void>) => work(tx),
    }),
  };
});
type SendMessage = (input: {
  readonly text: string;
}) => Promise<{ delivered: boolean; channel: string }>;
const sendCustomerMessage = vi.fn<SendMessage>(() =>
  Promise.resolve({ delivered: true, channel: "webhook" }),
);
vi.mock("./transport", () => ({ sendCustomerMessage }));

const { dispatchOrderReceiptIfNeeded } = await import("./order-receipt");

beforeEach(() => {
  vi.clearAllMocks();
  findOrder.mockResolvedValue(ORDER);
  findAudit.mockResolvedValue(null);
});

describe("dispatchOrderReceiptIfNeeded", () => {
  it("رابط الإيصال على نطاق SITE_URL وبلغة الطلب", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://wrong.example.test");
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    vi.unstubAllEnvs();
    const text = sendCustomerMessage.mock.calls[0]?.[0].text ?? "";
    expect(text).toContain(`${SITE_URL}/ar/checkout/orders/${ORDER.publicToken}`);
    expect(text).not.toContain("wrong.example.test");
    expect(text).toContain("1499 ر.س");
    expect(createAudit).toHaveBeenCalledTimes(1);
  });

  it("سطر التدقيق بفاعل system ومصدر messaging في البيانات (يقبله القيد قبل ترحيل التوسعة وبعده)", async () => {
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    expect(createAudit).toHaveBeenCalledTimes(1);
    expect(createAudit.mock.calls[0]?.[0].data).toMatchObject({
      entityType: "order",
      entityId: ORDER.id,
      action: "order.receipt_sent",
      actor: "system",
      data: { source: "messaging", channel: "webhook", reference: ORDER.reference },
    });
  });

  it("الطلب الإنجليزي: رابط /en", async () => {
    findOrder.mockResolvedValue({ ...ORDER, locale: "en" });
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    const text = sendCustomerMessage.mock.calls[0]?.[0].text ?? "";
    expect(text).toContain(`${SITE_URL}/en/checkout/orders/${ORDER.publicToken}`);
  });

  it("لا يرسل لطلب غير مدفوع ولا يكرر ما أُرسل", async () => {
    findOrder.mockResolvedValue({ ...ORDER, status: "pending_payment" });
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    findOrder.mockResolvedValue(ORDER);
    findAudit.mockResolvedValue({ id: "audit-1" });
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    expect(sendCustomerMessage).not.toHaveBeenCalled();
  });

  it("فشل الإرسال لا يُسجَّل إرسالًا (يُعاد لاحقًا)", async () => {
    sendCustomerMessage.mockResolvedValueOnce({ delivered: false, channel: "unconfigured" });
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    expect(createAudit).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith("order.receipt_not_delivered", {
      orderId: ORDER.id,
      reference: ORDER.reference,
      channel: "unconfigured",
    });
  });

  it("من لم ينل الحجز لا يرسل", async () => {
    claim.mockResolvedValueOnce([{ claimed: false }]);
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    expect(sendCustomerMessage).not.toHaveBeenCalled();
  });

  it("طلب النادي باسم مسار الأبطال ورابط صفحة طلبه", async () => {
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    const text = sendCustomerMessage.mock.calls[0]?.[0].text ?? "";
    expect(text).toContain("مسار الأبطال");
    expect(text).not.toContain("يلا ستارت");
  });

  it.each([
    [null, `${SITE_URL}/online/sign-in`],
    ["start.example.test", "https://start.example.test/online/sign-in"],
  ])("طلب يلا ستارت (المضيف %s) باسمها ورابط دخولها", async (domain, link) => {
    yallaDomain = domain;
    findOrder.mockResolvedValue({ ...ORDER, items: [{ kind: "digital_program" }] });
    await dispatchOrderReceiptIfNeeded(ORDER.id);
    yallaDomain = null;
    const text = sendCustomerMessage.mock.calls[0]?.[0].text ?? "";
    expect(text).toContain("يلا ستارت");
    expect(text).not.toContain("مسار الأبطال");
    expect(text).not.toContain(ORDER.publicToken);
    expect(text.endsWith(`\n${link}`)).toBe(true);
  });
});
