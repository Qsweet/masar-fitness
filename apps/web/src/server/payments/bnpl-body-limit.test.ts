import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WEBHOOK_MAX_BODY_BYTES } from "@/config/payments";

/** EA-044: جسم متدفق بلا `content-length` يُقطع عند الحد، ولا يُخزَّن كله في الذاكرة قبل المصادقة. */
vi.mock("@masar/db", () => ({}));
vi.mock("../db", () => ({ getDb: () => ({}) }));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "https://site.example" }) }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../messaging/order-receipt", () => ({ dispatchOrderReceiptIfNeeded: vi.fn() }));
vi.mock("./throttle", () => ({ allowWebhookFromIp: () => true }));

const { handleBnplWebhook } = await import("./bnpl-runtime");

const CHUNK_BYTES = 16_384;
const OFFERED_CHUNKS = 200;

beforeEach(() => {
  vi.stubEnv("TABBY_SECRET_KEY", "sk_test_tabby-fixture-secret");
  vi.stubEnv("TABBY_MERCHANT_CODE", "MASAR_SA");
  vi.stubEnv("TAMARA_API_TOKEN", "tamara-fixture-token");
  vi.stubEnv("TAMARA_NOTIFICATION_TOKEN", "tamara-fixture-notification");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe.each(["tabby", "tamara"] as const)("إشعار %s بجسم متدفق كبير", (provider) => {
  it("413 بعد قراءة الحد وحده، ويُلغى الباقي", async () => {
    let produced = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (produced === OFFERED_CHUNKS) {
          controller.close();
          return;
        }
        produced += 1;
        controller.enqueue(new Uint8Array(CHUNK_BYTES).fill(32));
      },
      cancel,
    });
    const init: RequestInit & { duplex: "half" } = { method: "POST", body, duplex: "half" };
    const request = new Request(`https://site.example/api/payments/webhooks/${provider}`, init);
    expect(request.headers.has("content-length")).toBe(false);
    expect((await handleBnplWebhook(request, provider)).status).toBe(413);
    expect(cancel).toHaveBeenCalledOnce();
    expect(produced * CHUNK_BYTES).toBeLessThan(WEBHOOK_MAX_BODY_BYTES + 4 * CHUNK_BYTES);
  });
});
