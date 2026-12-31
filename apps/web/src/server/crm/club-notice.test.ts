import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock("@/server/logger", () => ({ logger }));

const { sendClubNotice, CLUB_DOWN, CLUB_OPTED_OUT } = await import("./club-notice");

const SECRET = "s".repeat(40);
const NOTICE = {
  id: "11111111-2222-3333-4444-555555555555",
  kind: "due",
  phoneE164: "+966550123456",
  text: "قسطك 1 من 7 https://club.example.test/ar/checkout/orders/token",
};
const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CRM_WEBHOOK_URL", "https://crm.example.test/website_hook.php");
  vi.stubEnv("CRM_WEBHOOK_SECRET", SECRET);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function reply(status: number, body: unknown) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

describe("تنبيه القسط من واتساب النادي", () => {
  it("يُرسل بمعرّفه الثابت موقَّعًا", async () => {
    reply(200, { ok: true });
    expect(await sendClubNotice(NOTICE)).toEqual({ kind: "accepted", status: 200 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { body: string }];
    const headers = init.headers as Record<string, string>;
    const signed = `${headers["X-Masar-Timestamp"] ?? ""}.${init.body}`;
    expect(url).toBe("https://crm.example.test/website_member.php");
    expect(headers["X-Masar-Signature"]).toBe(
      createHmac("sha256", SECRET).update(signed).digest("hex"),
    );
    expect(JSON.parse(init.body)).toEqual({
      id: NOTICE.id,
      event: "installment.notice",
      data: { mobile: NOTICE.phoneE164, kind: "due", text: NOTICE.text },
    });
  });

  it.each([
    [409, { ok: false, reason: "blocked" }, { kind: "refused", reason: CLUB_OPTED_OUT }],
    [409, { ok: false, reason: "limited" }, { kind: "not_sent", reason: "club_limited" }],
    [409, { ok: false, reason: "unknown" }, { kind: "ambiguous", reason: "connection_lost" }],
    [503, { ok: false, reason: "refused" }, { kind: "not_sent", reason: "club_number_refused" }],
    [503, { ok: false, reason: "down" }, { kind: "not_sent", reason: CLUB_DOWN }],
    [503, { ok: false, reason: "busy" }, { kind: "not_sent", reason: CLUB_DOWN }],
    [502, { ok: false, reason: "unknown" }, { kind: "ambiguous", reason: "connection_lost" }],
    [500, "خطأ", { kind: "rejected", status: 500 }],
    [400, { ok: false }, { kind: "refused", reason: "club_rejected" }],
  ])("رد %i %o", async (status, body, outcome) => {
    reply(status, body);
    expect(await sendClubNotice(NOTICE)).toEqual(outcome);
  });

  it("مهلة: لا تُعرف نتيجتها، ولا رقم ولا نص في السجل", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("t"), { name: "TimeoutError" }));
    expect(await sendClubNotice(NOTICE)).toEqual({ kind: "ambiguous", reason: "timeout" });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/550123456|قسطك/u);
  });

  it("الربط مطفأ: لا اتصال", async () => {
    vi.stubEnv("CRM_WEBHOOK_URL", "");
    vi.stubEnv("CRM_WEBHOOK_SECRET", "");
    expect(await sendClubNotice(NOTICE)).toEqual({ kind: "not_sent", reason: "unconfigured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
