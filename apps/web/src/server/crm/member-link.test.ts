import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock("@/server/logger", () => ({ logger }));

const { askClubMember, clubLinkConfigured, sendClubCode } = await import("./member-link");

const SECRET = "s".repeat(40);
const PHONE = "+966550123456";
const fetchMock = vi.fn();

function reply(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
}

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

describe("سؤال نادارو عن المشترك", () => {
  it("يُرسل إلى صفحة السؤال موقَّعًا بسر الربط", async () => {
    reply({ ok: true, active: true, until: "2027-03-01" });
    expect(await askClubMember(PHONE)).toEqual({
      kind: "answered",
      until: { year: 2027, month: 3, day: 1 },
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { body: string }];
    const headers = init.headers as Record<string, string>;
    const signed = `${headers["X-Masar-Timestamp"] ?? ""}.${init.body}`;
    expect(url).toBe("https://crm.example.test/website_member.php");
    expect(headers["X-Masar-Signature"]).toBe(
      createHmac("sha256", SECRET).update(signed).digest("hex"),
    );
    expect(JSON.parse(init.body)).toMatchObject({ event: "member.check", data: { mobile: PHONE } });
  });

  it("غير مشترك جواب، لا عطل", async () => {
    reply({ ok: true, active: false, until: null });
    expect(await askClubMember(PHONE)).toEqual({ kind: "answered", until: null });
  });

  it.each([
    [{ ok: true, active: true, until: null }, 200],
    [{ ok: true, active: true, until: "soon" }, 200],
    [{ ok: true }, 200],
    [{ ok: false }, 401],
    [{ ok: false }, 404],
  ])("رد غير مفهوم %o (%i) لا يُعد عضوية ولا نفيًا لها", async (body, status) => {
    reply(body, status);
    expect(await askClubMember(PHONE)).toEqual({ kind: "unavailable" });
  });

  it("انقطاع الشبكة لا يُرمى ولا يكتب الجوال في السجل", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await askClubMember(PHONE)).toEqual({ kind: "unavailable" });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("550123456");
  });

  it("الربط مطفأ أو عنوانه غير معروف: لا اتصال", async () => {
    vi.stubEnv("CRM_WEBHOOK_URL", "https://crm.example.test/other.php");
    expect(clubLinkConfigured()).toBe(false);
    expect(await sendClubCode(PHONE, "123456", "ar")).toBe(false);
    vi.stubEnv("CRM_WEBHOOK_URL", "");
    vi.stubEnv("CRM_WEBHOOK_SECRET", "");
    expect(await askClubMember(PHONE)).toEqual({ kind: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("الرمز: نجاح الإرسال ورفضه", async () => {
    reply({ ok: true });
    expect(await sendClubCode(PHONE, "123456", "en")).toBe(true);
    reply({ ok: false, reason: "limited" }, 409);
    expect(await sendClubCode(PHONE, "123456", "en")).toBe(false);
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("123456");
  });
});
