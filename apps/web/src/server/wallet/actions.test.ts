import { DomainError, WALLET_TOPUP_PRESETS_MINOR, err, ok } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * حدود إجراءات المحفظة: الشحن بلا دفع اختصار معاينة يفشل مغلقًا (P0-2)، ورابط العودة من `SITE_URL`
 * (P1-4)، ونص رفض السداد بحسب سببه. القاعدة والمزوّد مستبدلان: لا بيئة ولا اتصال.
 */
const SITE_URL = "https://shop.example.test";
const AUTH = { customerId: "customer-1", clubId: "club-1" };
const AMOUNT = WALLET_TOPUP_PRESETS_MINOR[0];
const TOKEN = "public-token-abc";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ SITE_URL }) }));
const previewShortcutsAllowed = vi.fn(() => false);
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed }));
const readAuthenticatedCustomer = vi.fn((): Promise<unknown> => Promise.resolve(AUTH));
vi.mock("@/server/account/session", () => ({ readAuthenticatedCustomer }));
type CreateTopup = (args: {
  readonly data: Record<string, unknown>;
}) => Promise<{ readonly id: string }>;
const createTopup = vi.fn<CreateTopup>(() => Promise.resolve({ id: "0f0e0d0c-topup" }));
const updateTopup = vi.fn(() => Promise.resolve({}));
vi.mock("@/server/db", () => ({
  getDb: () => ({ walletTopup: { create: createTopup, update: updateTopup } }),
}));
const creditWalletLedger = vi.fn(() => Promise.resolve(ok({})));
vi.mock("@masar/db", () => ({
  creditWalletLedger,
  getOrCreateWalletAccount: vi.fn(() => Promise.resolve({ id: "wallet-1" })),
}));
interface HostedInput {
  readonly successUrl: string;
  readonly backUrl: string;
}
const HOSTED = { sessionId: "inv_1", redirectUrl: "https://pay.example.test/inv_1" };
const createHostedPayment = vi.fn<(input: HostedInput) => Promise<unknown>>(() =>
  Promise.resolve(ok(HOSTED)),
);
const getPayments = vi.fn((): unknown => null);
vi.mock("@/server/payments/runtime", () => ({ getPayments }));
const dispatchOrderReceiptIfNeeded = vi.fn(() => Promise.resolve());
vi.mock("@/server/messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded }));
const logCheckoutFailure = vi.fn();
vi.mock("@/server/checkout/failure", () => ({ logCheckoutFailure }));
const payOrderFromWallet = vi.fn(
  (): Promise<unknown> => Promise.resolve(ok({ orderId: "order-1", reference: "MA-000123" })),
);
vi.mock("./pay-order-refresh", () => ({ payOrderFromWalletRefreshing: payOrderFromWallet }));

const walletTopupOpen = vi.fn(() => true);
vi.mock("./topup-open", () => ({ walletTopupOpen }));
const { createWalletTopupAction, payOrderWithWalletAction } = await import("./actions");

function runtime(providerId: string) {
  return { deps: { provider: { id: providerId, createHostedPayment } } };
}

beforeEach(() => {
  vi.clearAllMocks();
  previewShortcutsAllowed.mockReturnValue(false);
  getPayments.mockReturnValue(null);
  readAuthenticatedCustomer.mockResolvedValue(AUTH);
});

describe("createWalletTopupAction: لا رصيد بلا دفع خارج المعاينة المثبتة", () => {
  it.each([
    ["الدفع مطفأ", null],
    ["المزوّد وهمي", runtime("fake")],
  ])("%s وخارج المعاينة (ولو الفهرسة مطفأة): يُرفض بلا أي كتابة", async (_label, payments) => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    getPayments.mockReturnValue(payments);
    const result = await createWalletTopupAction(AMOUNT, true);
    vi.unstubAllEnvs();
    expect(result.ok).toBe(false);
    expect(result.redirectUrl).toBeNull();
    expect(createTopup).not.toHaveBeenCalled();
    expect(creditWalletLedger).not.toHaveBeenCalled();
  });

  it("الشحن مغلق حتى يفتحه المالك: لا جلسة بوابة ولو كان المزوّد حقيقيًا", async () => {
    walletTopupOpen.mockReturnValueOnce(false);
    getPayments.mockReturnValue(runtime("moyasar"));
    expect((await createWalletTopupAction(AMOUNT, true)).ok).toBe(false);
    expect(createTopup).not.toHaveBeenCalled();
    expect(createHostedPayment).not.toHaveBeenCalled();
  });

  it("في المعاينة المثبتة وبلا مزوّد: شحن معاينة معلَّم provider=preview", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    const result = await createWalletTopupAction(AMOUNT, true);
    expect(result.ok).toBe(true);
    expect(createTopup.mock.calls[0]?.[0].data).toMatchObject({
      provider: "preview",
      status: "settled",
    });
    expect(creditWalletLedger).toHaveBeenCalledTimes(1);
  });

  it("بمزوّد حقيقي: جلسة بوابة بلا قيد رصيد، ورابط العودة على SITE_URL", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    getPayments.mockReturnValue(runtime("moyasar"));
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://wrong.example.test");
    const result = await createWalletTopupAction(AMOUNT, false);
    vi.unstubAllEnvs();
    expect(result).toMatchObject({ ok: true, redirectUrl: "https://pay.example.test/inv_1" });
    expect(creditWalletLedger).not.toHaveBeenCalled();
    const hosted = createHostedPayment.mock.calls[0]?.[0];
    expect(hosted?.successUrl).toBe(`${SITE_URL}/en/account`);
    expect(hosted?.backUrl).toBe(`${SITE_URL}/en/account`);
  });

  it("مبلغ خارج القيم المعتمدة أو زائر بلا جلسة: رفض قبل أي كتابة", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    expect((await createWalletTopupAction(AMOUNT + 1, true)).ok).toBe(false);
    readAuthenticatedCustomer.mockResolvedValue(null);
    expect((await createWalletTopupAction(AMOUNT, true)).ok).toBe(false);
    expect(createTopup).not.toHaveBeenCalled();
  });
});

describe("payOrderWithWalletAction", () => {
  it("نجاح: يمرر الرمز وهوية الجلسة ويرسل الإيصال", async () => {
    const result = await payOrderWithWalletAction(TOKEN, "ar");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("MA-000123");
    expect(payOrderFromWallet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ publicToken: TOKEN, customerId: AUTH.customerId }),
    );
    expect(dispatchOrderReceiptIfNeeded).toHaveBeenCalledWith("order-1");
  });

  it("عطل الإيصال بعد السداد يُسجَّل ولا يقلب النجاح فشلًا", async () => {
    dispatchOrderReceiptIfNeeded.mockRejectedValueOnce(new Error("audit rejected"));
    const result = await payOrderWithWalletAction(TOKEN, "ar");
    expect(result.ok).toBe(true);
    expect(logCheckoutFailure).toHaveBeenCalledWith(
      "payment.wallet_receipt_failed",
      expect.any(Error),
    );
  });

  it("محاولة بوابة حيّة: رسالة توضّح السبب، وبلا إيصال", async () => {
    const refusal = err(new DomainError("conflict", "payment.attempt_in_progress"));
    payOrderFromWallet.mockResolvedValueOnce(refusal);
    const result = await payOrderWithWalletAction(TOKEN, "ar");
    expect(result.ok).toBe(false);
    expect(result.message).toContain("بوابة الدفع");
    expect(dispatchOrderReceiptIfNeeded).not.toHaveBeenCalled();
  });

  it.each([
    ["order.not_payable", "غير متاح للسداد"],
    ["wallet.insufficient_balance", "غير كافٍ"],
    ["order.already_paid", "تعذّر إتمام السداد"],
  ])("سبب الرفض %s له نصه", async (reason, text) => {
    payOrderFromWallet.mockResolvedValueOnce(err(new DomainError("conflict", reason)));
    const result = await payOrderWithWalletAction(TOKEN, "ar");
    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain(text);
  });

  it("بلا جلسة: لا يصل إلى القاعدة", async () => {
    readAuthenticatedCustomer.mockResolvedValue(null);
    expect((await payOrderWithWalletAction(TOKEN, "en")).ok).toBe(false);
    expect(payOrderFromWallet).not.toHaveBeenCalled();
  });
});
