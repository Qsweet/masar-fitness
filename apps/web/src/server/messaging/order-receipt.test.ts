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
};

vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL }) }));
const findOrder = vi.fn((): Promise<unknown> => Promise.resolve(ORDER));
const findAudit = vi.fn((): Promise<unknown> => Promise.resolve(null));
const createAudit = vi.fn(() => Promise.resolve({}));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    order: { findUnique: findOrder },
    auditLog: { findFirst: findAudit, create: createAudit },
  }),
}));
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
  });
});
