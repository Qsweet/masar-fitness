import { beforeEach, describe, expect, it, vi } from "vitest";

/** رابط دخول يلا ستارت: لا يكشف وجود البريد برد ولا بزمن، والحد قبل أي بحث (EA-008). */
const MEMBER = "member@example.test";
const MAIL = { url: "https://mail.example.test/send", token: "mail-token" };

class Redirected extends Error {}

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
const scheduled: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    scheduled.push(task);
  },
}));
vi.mock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.7") }));
vi.mock("../env", () => ({ getEnv: () => ({ SITE_URL: "http://127.0.0.1:3100" }) }));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ logger }));
const issueClaim = vi.fn((email: string) => Promise.resolve(email === MEMBER ? "claim" : null));
const openLink = vi.fn<(token: string, join: boolean) => Promise<number | "join" | null>>(() =>
  Promise.resolve(0),
);
vi.mock("./claims", () => ({ CLAIM_MINUTES: 15, issueClaim }));
vi.mock("./auth", () => ({
  openLink,
  clearSession: vi.fn(),
  issueSessionForOrder: vi.fn(),
  readPurchase: vi.fn(),
}));
vi.mock("./config", () => ({
  mailConfig: () => MAIL,
  onlineEnabled: () => true,
  onlinePreview: () => false,
}));
const allowSignInLink = vi.fn(() => Promise.resolve("allowed"));
const allowSignInClaim = vi.fn(() => Promise.resolve("allowed"));
vi.mock("./throttle", () => ({ allowSignInClaim, allowSignInLink }));
const fetchMail = vi.fn(() => Promise.resolve(new Response(null, { status: 200 })));
vi.stubGlobal("fetch", fetchMail);

const { activate, sendSignIn } = await import("./auth-actions");

function form(name: string, value: string): FormData {
  const data = new FormData();
  data.set(name, value);
  return data;
}

async function destination(run: Promise<void>): Promise<string> {
  try {
    await run;
  } catch (error) {
    if (error instanceof Redirected) return error.message;
    throw error;
  }
  throw new Error("no redirect");
}

beforeEach(() => {
  vi.clearAllMocks();
  scheduled.length = 0;
});

describe("sendSignIn", () => {
  it("بريد مشترك وغير مشترك: الوجهة نفسها، وبلا بحث ولا إرسال قبل الرد", async () => {
    const known = await destination(sendSignIn(form("email", MEMBER)));
    const unknown = await destination(sendSignIn(form("email", "ghost@example.test")));
    expect(unknown).toBe(known);
    expect(issueClaim).not.toHaveBeenCalled();
    expect(fetchMail).not.toHaveBeenCalled();
    await Promise.all(scheduled.map((task) => task()));
    expect(fetchMail).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["limited", "link_limited"],
    ["unavailable", "service_off"],
  ])("%s: لا وعد برسالة لن تصل، ولا شيء يُجدول", async (decision, notice) => {
    allowSignInLink.mockResolvedValueOnce(decision);
    const refused = await destination(sendSignIn(form("email", MEMBER.toUpperCase())));
    expect(refused).toBe(`/online/sign-in?notice=${notice}`);
    expect(allowSignInLink).toHaveBeenCalledWith("203.0.113.7", MEMBER);
    expect(scheduled).toHaveLength(0);
  });

  it("فشل مزوّد البريد يُسجَّل بلا بريد ولا رابط", async () => {
    fetchMail.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await destination(sendSignIn(form("email", MEMBER)));
    await Promise.all(scheduled.map((task) => task()));
    expect(logger.error).toHaveBeenCalledWith("online.sign_in_mail_failed", { status: 500 });
  });
});

describe("activate", () => {
  it("الحد يسبق استهلاك الرابط", async () => {
    allowSignInClaim.mockResolvedValueOnce("limited").mockResolvedValueOnce("unavailable");
    expect(await destination(activate(form("proof", "claim")))).toContain("notice=link_limited");
    expect(await destination(activate(form("proof", "claim")))).toContain("notice=service_off");
    expect(openLink).not.toHaveBeenCalled();
    expect(await destination(activate(form("proof", "claim")))).toBe("/online/today");
  });

  it("مشتريات تلزم موافقة على جمعها: يعود إلى الصفحة بالرابط نفسه، والموافقة تُمرَّر", async () => {
    openLink.mockResolvedValueOnce("join");
    expect(await destination(activate(form("proof", "claim")))).toBe(
      "/online/activate?notice=join#claim",
    );
    expect(openLink).toHaveBeenLastCalledWith("claim", false);
    const agreed = form("proof", "claim");
    agreed.set("join", "yes");
    openLink.mockResolvedValueOnce(1);
    expect(await destination(activate(agreed))).toContain("notice=period_added");
    expect(openLink).toHaveBeenLastCalledWith("claim", true);
  });
});
