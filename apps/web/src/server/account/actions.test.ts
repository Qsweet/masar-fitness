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
/** `null` = رمز صدر داخل نافذة التهدئة (القرار ذرّي في القاعدة). */
const issueCustomerOtpChallengeAfterCooldown = vi.fn(
  (): Promise<{ code: string } | null> => Promise.resolve({ code: OTP_CODE }),
);
vi.mock("@masar/db", () => ({
  createCustomerSession,
  issueCustomerOtpChallengeAfterCooldown,
  verifyCustomerOtpChallenge: vi.fn(),
}));
const setCustomerSessionCookie = vi.fn(() => Promise.resolve());
vi.mock("./session", () => ({ setCustomerSessionCookie, revokeCustomerSessionCookie: vi.fn() }));
vi.mock("./lookup", () => ({ loadMemberSnapshot: vi.fn(() => Promise.resolve(SNAPSHOT)) }));
const sendCustomerMessage = vi.fn(
  (): Promise<unknown> => Promise.resolve({ delivered: true, channel: "preview" }),
);
vi.mock("@/server/messaging/transport", () => ({ sendCustomerMessage }));

const { lookupMemberAction, requestMemberOtpAction } = await import("./actions");

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  previewShortcutsAllowed.mockReturnValue(false);
  findCustomer.mockResolvedValue(CUSTOMER);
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

  it("بوابة غير مهيّأة: يُرفض بلا ادعاء إرسال", async () => {
    sendCustomerMessage.mockResolvedValueOnce({ delivered: false, channel: "unconfigured" });
    const result = await requestMemberOtpAction(DEMO_MEMBER_PHONE, "ar");
    expect(result.ok).toBe(false);
    expect(result.previewCode).toBeUndefined();
  });

  it("داخل نافذة التهدئة: لا رمز جديد ولا رسالة", async () => {
    issueCustomerOtpChallengeAfterCooldown.mockResolvedValueOnce(null);
    sendCustomerMessage.mockClear();
    const result = await requestMemberOtpAction(DEMO_MEMBER_PHONE, "ar");
    expect(result).toMatchObject({ ok: false });
    expect(result.previewCode).toBeUndefined();
    expect(sendCustomerMessage).not.toHaveBeenCalled();
  });

  it("رقم غير مسجّل: الرد نفسه خارج المعاينة (لا تعداد)، وصريح داخلها", async () => {
    findCustomer.mockResolvedValue(null);
    const hidden = await requestMemberOtpAction("0501234567", "ar");
    expect(hidden.ok).toBe(true);
    expect(issueCustomerOtpChallengeAfterCooldown).not.toHaveBeenCalled();
    previewShortcutsAllowed.mockReturnValue(true);
    const open = await requestMemberOtpAction("0501234567", "ar");
    expect(open.ok).toBe(false);
  });
});
