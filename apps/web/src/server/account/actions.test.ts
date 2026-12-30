import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_MEMBER_PHONE } from "./demo";

/**
 * حدود إجراءات الحساب (SEC-01): اختصارات المعاينة تُفتح بقرار `previewShortcutsAllowed` وحده، لا
 * بقيمة `SITE_INDEXABLE`. القاعدة والجلسة والرسائل مستبدلة: الملف اختبار وحدة لا يحتاج بيئة ولا
 * قاعدة (كان الاختبار الثالث يفشل بلا `DATABASE_URL` لأنه يصل إلى `getDb()` الحقيقية).
 */
const SNAPSHOT = {
  customerName: "عميل تجريبي",
  mobile: "0550123456",
  membership: null,
  orders: [],
};
const CUSTOMER = { id: "customer-1", clubId: "club-1" };
const OTP_CODE = "482913";

const previewShortcutsAllowed = vi.fn(() => false);
vi.mock("@/server/preview-mode", () => ({ previewShortcutsAllowed }));
const findCustomer = vi.fn((): Promise<unknown> => Promise.resolve(CUSTOMER));
vi.mock("@/server/db", () => ({
  getDb: () => ({
    club: { findFirst: () => Promise.resolve({ id: CUSTOMER.clubId }) },
    customer: { findFirst: findCustomer },
  }),
}));
const createCustomerSession = vi.fn(() =>
  Promise.resolve({ token: "session-token", expiresAt: new Date("2027-01-01T00:00:00Z") }),
);
const issueCustomerOtpChallengeAfterCooldown = vi.fn(
  (): Promise<{ code: string } | null> => Promise.resolve({ code: OTP_CODE }),
);
const ensureVerifiedCustomer = vi.fn(() => Promise.resolve(CUSTOMER.id));
const verifyCustomerOtpChallenge = vi.fn(() => Promise.resolve(false));
vi.mock("@masar/db", () => ({
  createCustomerSession,
  ensureVerifiedCustomer,
  issueCustomerOtpChallengeAfterCooldown,
  verifyCustomerOtpChallenge,
}));
vi.mock("@/server/checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.7") }));
const LEASES = [{ exhausted: false }];
const decideOtpSend = vi.fn(() => Promise.resolve("allowed"));
const reserveOtpVerification = vi.fn(
  (): Promise<unknown> => Promise.resolve({ allowed: true, leases: LEASES }),
);
vi.mock("./throttle", () => ({ decideOtpSend, reserveOtpVerification }));
const releaseLimits = vi.fn(() => Promise.resolve());
vi.mock("@/server/rate-limit/shared", () => ({
  releaseLimits,
  limitRefusal: (scope: string | null) => (scope === null ? "unavailable" : "daily"),
}));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("@/server/logger", () => ({ logger }));
/** ما جُدول بعد الرد: لا يعمل حتى يشغّله الاختبار، كما لا ينتظره الطالب. */
const scheduled: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    scheduled.push(task);
  },
}));
async function runScheduled(): Promise<void> {
  await Promise.all(scheduled.splice(0).map((task) => task()));
}
const askClubMember = vi.fn(
  (): Promise<unknown> => Promise.resolve({ kind: "answered", until: null }),
);
vi.mock("@/server/crm/member-link", () => ({ askClubMember }));
const refreshClubMember = vi.fn(() => Promise.resolve({ kind: "unknown" }));
vi.mock("./club-member", () => ({ refreshClubMember }));
const setCustomerSessionCookie = vi.fn(() => Promise.resolve());
vi.mock("./session", () => ({ setCustomerSessionCookie, revokeCustomerSessionCookie: vi.fn() }));
vi.mock("./lookup", () => ({ loadMemberSnapshot: vi.fn(() => Promise.resolve(SNAPSHOT)) }));
const sendCustomerMessage = vi.fn(
  (): Promise<unknown> => Promise.resolve({ delivered: true, channel: "preview" }),
);
const signInCodesAvailable = vi.fn(() => true);
vi.mock("@/server/messaging/transport", () => ({
  sendCustomerMessage,
  signInCodesAvailable,
}));

const { lookupMemberAction, requestMemberOtpAction, verifyMemberOtpAction } =
  await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  previewShortcutsAllowed.mockReturnValue(false);
  findCustomer.mockResolvedValue(CUSTOMER);
  scheduled.length = 0;
});

describe("lookupMemberAction (بوابة أمان /account — SEC-01)", () => {
  it("مغلقة خارج المعاينة المثبتة حتى للرقم التجريبي، ولو كانت الفهرسة مطفأة", async () => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    const result = await lookupMemberAction(DEMO_MEMBER_PHONE, "ar");
    expect(result).toEqual({ ok: false, snapshot: null });
    expect(findCustomer).not.toHaveBeenCalled();
    expect(createCustomerSession).not.toHaveBeenCalled();
    expect(setCustomerSessionCookie).not.toHaveBeenCalled();
  });

  it("ترفض أي رقم غير الرقم التجريبي في المعاينة لمنع تعداد أرقام العملاء", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    const result = await lookupMemberAction("0501234567", "ar");
    expect(result).toEqual({ ok: false, snapshot: null });
    expect(createCustomerSession).not.toHaveBeenCalled();
  });

  it("تسمح بالرقم التجريبي وحده في بيئة المعاينة", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    const result = await lookupMemberAction(DEMO_MEMBER_PHONE, "ar");
    expect(result).toEqual({ ok: true, snapshot: SNAPSHOT });
    expect(createCustomerSession).toHaveBeenCalledTimes(1);
    expect(setCustomerSessionCookie).toHaveBeenCalledTimes(1);
  });
});

describe("requestMemberOtpAction: رمز التحقق لا يرجع للمتصفح خارج المعاينة", () => {
  it("خارج المعاينة: لا previewCode ولو قالت القناة preview والفهرسة مطفأة", async () => {
    vi.stubEnv("SITE_INDEXABLE", "false");
    const result = await requestMemberOtpAction(DEMO_MEMBER_PHONE, "ar");
    expect(result.ok).toBe(true);
    expect(result.previewCode).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain(OTP_CODE);
  });

  it("في المعاينة المثبتة وبلا بوابة رسائل: يرجع الرمز لتسهيل الاختبار", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    const result = await requestMemberOtpAction(DEMO_MEMBER_PHONE, "ar");
    expect(result.previewCode).toBe(OTP_CODE);
  });

  it("في المعاينة وببوابة رسائل حقيقية: الرمز يذهب للجوال وحده", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    sendCustomerMessage.mockResolvedValueOnce({ delivered: true, channel: "webhook" });
    const result = await requestMemberOtpAction(DEMO_MEMBER_PHONE, "ar");
    expect(result.ok).toBe(true);
    expect(result.previewCode).toBeUndefined();
  });

  it("في المعاينة ورقم غير مسجّل: رد صريح", async () => {
    previewShortcutsAllowed.mockReturnValue(true);
    findCustomer.mockResolvedValue(null);
    expect((await requestMemberOtpAction("0501234567", "ar")).ok).toBe(false);
  });
});

/** كل حالة كانت تفرّق بين رقم مسجَّل وغيره قبل EA-008: التهدئة، وعطل البوابة، وانتظار الإرسال. */
describe("requestMemberOtpAction: لا يكشف وجود الحساب", () => {
  async function bothPhones(locale: "ar" | "en" = "ar") {
    findCustomer.mockResolvedValue(CUSTOMER);
    const registered = await requestMemberOtpAction("0550123456", locale);
    findCustomer.mockResolvedValue(null);
    const unknown = await requestMemberOtpAction("0501234567", locale);
    return { registered, unknown };
  }

  it("الرد نفسه، ولا يُبحث عن العميل ولا يُرسل شيء قبل الرد", async () => {
    const { registered, unknown } = await bothPhones();
    expect(registered.ok).toBe(true);
    expect(unknown).toEqual(registered);
    expect(findCustomer).not.toHaveBeenCalled();
    expect(sendCustomerMessage).not.toHaveBeenCalled();
    expect(scheduled).toHaveLength(2);
  });

  it("بعد الرد: المسجَّل وحده يصدر له رمز", async () => {
    await requestMemberOtpAction("0550123456", "ar");
    await runScheduled();
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
    findCustomer.mockResolvedValue(null);
    await requestMemberOtpAction("0501234567", "ar");
    await runScheduled();
    expect(issueCustomerOtpChallengeAfterCooldown).toHaveBeenCalledTimes(1);
    expect(sendCustomerMessage).toHaveBeenCalledTimes(1);
  });

  it.each(["cooldown", "short", "daily", "unavailable"])(
    "الحد (%s) يسري على الرقمين بالرد نفسه",
    async (decision) => {
      decideOtpSend.mockResolvedValueOnce(decision).mockResolvedValueOnce(decision);
      const { registered, unknown } = await bothPhones();
      expect(registered.ok).toBe(false);
      expect(unknown).toEqual(registered);
      expect(scheduled).toHaveLength(0);
    },
  );

  it("غياب مفتاح المحدِّد: «الخدمة غير متاحة» لا «محاولات كثيرة»", async () => {
    decideOtpSend.mockResolvedValueOnce("unavailable");
    const { message } = await requestMemberOtpAction("0550123456", "ar");
    expect(message).toContain("الخدمة غير متاحة حاليًا");
    expect(message).not.toContain("محاولات");
  });

  it("بوابة غير مهيّأة: يُرفض الرقمان بالرد نفسه بلا ادعاء إرسال", async () => {
    signInCodesAvailable.mockReturnValueOnce(false).mockReturnValueOnce(false);
    const { registered, unknown } = await bothPhones("en");
    expect(registered.ok).toBe(false);
    expect(unknown).toEqual(registered);
    expect(scheduled).toHaveLength(0);
  });

  it("فشل الإرسال أو عطل القاعدة بعد الرد يُسجَّل بلا رقم ولا رمز", async () => {
    sendCustomerMessage.mockResolvedValueOnce({ delivered: false, channel: "webhook" });
    expect((await requestMemberOtpAction("0550123456", "ar")).ok).toBe(true);
    await runScheduled();
    findCustomer.mockRejectedValueOnce(new Error("db down"));
    await requestMemberOtpAction("0550123456", "ar");
    await runScheduled();
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logger.error.mock.calls)).not.toMatch(/550123456|482913/);
  });
});

describe("verifyMemberOtpAction: الحجز قبل المقارنة", () => {
  it("تجاوز الحد (أو تعطّل المحدِّد) يرفض بلا مقارنة", async () => {
    reserveOtpVerification.mockResolvedValueOnce({ allowed: false, scope: null });
    const result = await verifyMemberOtpAction("0550123456", OTP_CODE, "ar");
    expect(result).toMatchObject({ ok: false, snapshot: null });
    expect(verifyCustomerOtpChallenge).not.toHaveBeenCalled();
  });

  it("الخاطئ يبقى معدودًا، والصحيح يُرد ويفتح جلسة", async () => {
    expect((await verifyMemberOtpAction("0550123456", "000000", "ar")).ok).toBe(false);
    expect(releaseLimits).not.toHaveBeenCalled();
    expect(createCustomerSession).not.toHaveBeenCalled();
    verifyCustomerOtpChallenge.mockResolvedValueOnce(true);
    expect((await verifyMemberOtpAction("0550123456", OTP_CODE, "ar")).ok).toBe(true);
    expect(releaseLimits).toHaveBeenCalledWith(LEASES);
    expect(setCustomerSessionCookie).toHaveBeenCalledTimes(1);
  });
});

describe("مشترك المقر (القرار 219)", () => {
  const UNTIL = { year: 2027, month: 3, day: 1 };

  it("لا طلب له في الموقع ويعرفه نادارو: يصدر الرمز ويُرسل", async () => {
    findCustomer.mockResolvedValue(null);
    askClubMember.mockResolvedValueOnce({ kind: "answered", until: UNTIL });
    await requestMemberOtpAction("0550123456", "ar");
    await runScheduled();
    expect(sendCustomerMessage).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "otp", login: { code: OTP_CODE, locale: "ar" } }),
    );
  });

  it.each([{ kind: "answered", until: null }, { kind: "unavailable" }])(
    "غير مشترك أو تعذّر السؤال (%o): لا رمز، والرد هو نفسه",
    async (answer) => {
      findCustomer.mockResolvedValue(null);
      askClubMember.mockResolvedValueOnce(answer);
      expect((await requestMemberOtpAction("0550123456", "ar")).ok).toBe(true);
      await runScheduled();
      expect(issueCustomerOtpChallengeAfterCooldown).not.toHaveBeenCalled();
      expect(sendCustomerMessage).not.toHaveBeenCalled();
    },
  );

  it("البحث عن العميل يشترط دفعًا أو اشتراكًا: طلب لم يُدفع لا يكفي لإرسال رسالة", async () => {
    await requestMemberOtpAction("0550123456", "ar");
    await runScheduled();
    expect(findCustomer).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ memberships: { some: {} } }, { orders: { some: { paidAt: { not: null } } } }],
        }) as unknown,
      }),
    );
  });

  it("صف العميل لا يُنشأ برمز خاطئ، ويُسأل عن الاشتراك بعد الرمز الصحيح", async () => {
    await verifyMemberOtpAction("0550123456", "000000", "ar");
    expect(ensureVerifiedCustomer).not.toHaveBeenCalled();
    verifyCustomerOtpChallenge.mockResolvedValueOnce(true);
    await verifyMemberOtpAction("0550123456", OTP_CODE, "ar");
    expect(ensureVerifiedCustomer).toHaveBeenCalledTimes(1);
    expect(refreshClubMember).toHaveBeenCalledWith({
      customerId: CUSTOMER.id,
      phoneE164: "+966550123456",
    });
  });
});
