import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** بوابة الرسائل تفشل مغلقة: بلا عنوان Webhook لا تدّعي الإرسال إلا في معاينة مثبتة. لا اتصال حقيقي. */
const previewShortcutsAllowed = vi.fn(() => false);
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed }));

const { sendCustomerMessage } = await import("./transport");

const MESSAGE = { phoneE164: "+966512345678", text: "رمز", kind: "otp" } as const;
const HOOK = "https://hooks.example.test/send";
const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() =>
  Promise.resolve(new Response(null, { status: 200 })),
);

beforeEach(() => {
  vi.clearAllMocks();
  previewShortcutsAllowed.mockReturnValue(false);
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sendCustomerMessage", () => {
  it("بلا بوابة وخارج المعاينة: غير مهيّأة، ولو كانت الفهرسة مطفأة", async () => {
    vi.stubEnv("MESSAGING_WEBHOOK_URL", "");
    vi.stubEnv("SITE_INDEXABLE", "false");
    expect(await sendCustomerMessage(MESSAGE)).toEqual({
      delivered: false,
      channel: "unconfigured",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("بلا بوابة وفي معاينة مثبتة: قناة preview بلا اتصال", async () => {
    vi.stubEnv("MESSAGING_WEBHOOK_URL", "");
    previewShortcutsAllowed.mockReturnValue(true);
    expect(await sendCustomerMessage(MESSAGE)).toEqual({ delivered: true, channel: "preview" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ببوابة مهيّأة: يرسل إليها بالرمز السري ولا يسأل عن المعاينة", async () => {
    vi.stubEnv("MESSAGING_WEBHOOK_URL", HOOK);
    vi.stubEnv("MESSAGING_WEBHOOK_TOKEN", "hook-token");
    expect(await sendCustomerMessage(MESSAGE)).toEqual({
      delivered: true,
      channel: "webhook",
      outcome: { kind: "accepted", status: 200 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(HOOK);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer hook-token");
    expect(previewShortcutsAllowed).not.toHaveBeenCalled();
  });

  it("فشل البوابة لا يُحسب إرسالًا", async () => {
    vi.stubEnv("MESSAGING_WEBHOOK_URL", HOOK);
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    expect(await sendCustomerMessage(MESSAGE)).toMatchObject({
      delivered: false,
      channel: "webhook",
    });
  });
});
