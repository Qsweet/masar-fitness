import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const previewShortcutsAllowed = vi.fn(() => false);
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed }));
const sendClubNotice = vi.fn(() => Promise.resolve({ kind: "accepted", status: 200 }));
vi.mock("@/server/crm/club-notice", () => ({ sendClubNotice, CLUB_DOWN: "club_down" }));

const { customerMessageChannel, installmentChannel, sendCustomerMessage } =
  await import("./transport");
const { noticeId } = await import("./installment-notice");

const MESSAGE = { phoneE164: "+966512345678", text: "نص" } as const;
const NOTICE = { id: "id-1", kind: "due" } as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("MESSAGING_WEBHOOK_URL", "");
  vi.stubEnv("CRM_WEBHOOK_URL", "https://crm.example.test/website_hook.php");
  vi.stubEnv("CRM_WEBHOOK_SECRET", "s".repeat(40));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("قناة تنبيهات الأقساط", () => {
  it("بلا بوابة: من واتساب النادي", async () => {
    expect(installmentChannel()).toBe("club");
    const sent = await sendCustomerMessage({ ...MESSAGE, kind: "installment", notice: NOTICE });
    expect(sent).toMatchObject({ delivered: true, channel: "club" });
    expect(sendClubNotice).toHaveBeenCalledWith({ ...MESSAGE, ...NOTICE });
  });

  it.each(["order_receipt", "abandoned_recovery"] as const)(
    "%s لا يخرج من واتساب النادي",
    async (kind) => {
      expect(customerMessageChannel()).toBe("unconfigured");
      expect((await sendCustomerMessage({ ...MESSAGE, kind })).delivered).toBe(false);
      expect(sendClubNotice).not.toHaveBeenCalled();
    },
  );

  it("الربط مطفأ: لا قناة", () => {
    vi.stubEnv("CRM_WEBHOOK_URL", "");
    vi.stubEnv("CRM_WEBHOOK_SECRET", "");
    expect(installmentChannel()).toBe("unconfigured");
  });
});

describe("معرّف التنبيه", () => {
  const claim = {
    orderId: "0198f000-0000-7000-8000-000000000001",
    sequence: 2,
    kind: "due",
    createdAt: new Date("2027-02-01T07:00:00Z"),
  } as const;

  it("ثابت في الإعادة، ويتغير بالقسط والنوع وإعادة الموظف", () => {
    expect(noticeId(claim)).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
    expect(noticeId({ ...claim })).toBe(noticeId(claim));
    const others = [
      { ...claim, sequence: 3 },
      { ...claim, kind: "paid" as const },
      { ...claim, createdAt: new Date("2027-02-02T07:00:00Z") },
    ].map(noticeId);
    expect(new Set([noticeId(claim), ...others]).size).toBe(4);
  });
});
