import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ترتيب الحفظ وسلوك الفشل (القرار 162) بلا قاعدة: الصف يُكتب قبل أن يرجع الرمز، وما لم يُحفظ لا رمز له
 * (الزائر يكمل عبر واتساب)، ولا يدخل السجل شيء مما كتبه.
 */
const IP = "203.0.113.7";
const TRIAL = { name: "خالد", mobile: "0551234567", goal: "muscle", slot: "evening", locale: "ar" };
const CONTACT = {
  name: "سارة الحربي",
  mobile: "0559876543",
  interest: "rehab",
  message: "إصابة في الركبة",
  locale: "ar",
};

const events: string[] = [];
const FUTURE = new Date(Date.now() + 7 * 86_400_000);
const PAST = new Date(Date.now() - 1000);
const EXPIRES_ON = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(FUTURE);
interface Pass {
  id: string;
  code: string;
  expiresAt: Date;
  status?: "issued" | "existing";
}
const HELD: Pass = { id: "lead-0", code: "MSR-DAY-4567", expiresAt: FUTURE };
const claimTrialPassUnderCap = vi.fn<
  (db: unknown, input: unknown, cap: unknown) => Promise<Pass | null>
>(() => {
  events.push("stored");
  return Promise.resolve({ ...HELD, id: "lead-1", status: "issued" });
});
const findTrialPass = vi.fn<(db: unknown, clubId: string, mobile: string) => Promise<Pass | null>>(
  () => Promise.resolve(null),
);
const storeContactLeadUnderCap = vi.fn<
  (db: unknown, input: unknown, cap: unknown) => Promise<{ id: string } | null>
>(() => {
  events.push("stored");
  return Promise.resolve({ id: "lead-2" });
});
const oldestClubId = vi.fn((): Promise<string | null> => Promise.resolve("club-1"));
vi.mock("@masar/db", () => ({
  claimTrialPassUnderCap,
  findTrialPass,
  oldestClubId,
  storeContactLeadUnderCap,
}));
vi.mock("../db", () => ({ getDb: () => ({}) }));
type Decision = "allowed" | "limited" | "unavailable";
const reserveLeadAddress = vi.fn<(ip: string, now: Date) => Promise<Decision>>(() =>
  Promise.resolve("allowed"),
);
const reserveLeadMobile = vi.fn<(mobile: string, now: Date) => Promise<Decision>>(() =>
  Promise.resolve("allowed"),
);
vi.mock("./throttle", () => ({ reserveLeadAddress, reserveLeadMobile }));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ logger }));

const { captureContactLead, captureTrialLead, resetDailyCapLogForTests } =
  await import("./capture");
const { LEAD_DAILY_CAP_PER_CLUB, LEAD_DAILY_CAP_LOG_INTERVAL_MS } = await import("@/config/leads");

const UNSAVED = { ok: true, status: "unsaved" };
const CAP: unknown = expect.objectContaining({ limit: LEAD_DAILY_CAP_PER_CLUB });

function logged(): string {
  return JSON.stringify([...logger.warn.mock.calls, ...logger.error.mock.calls]);
}

function order(mock: { mock: { invocationCallOrder: number[] } }): number {
  return mock.mock.invocationCallOrder[0] ?? 0;
}

beforeEach(() => {
  events.length = 0;
  vi.clearAllMocks();
  vi.useRealTimers();
  resetDailyCapLogForTests();
  oldestClubId.mockResolvedValue("club-1");
  reserveLeadAddress.mockResolvedValue("allowed");
  reserveLeadMobile.mockResolvedValue("allowed");
  findTrialPass.mockResolvedValue(null);
});

describe("captureTrialLead", () => {
  it("يحفظ الصف برمزه ثم يرجع الرمز نفسه ويوم نهاية صلاحيته بلا وقت", async () => {
    const result = await captureTrialLead(TRIAL, IP).then((value) => {
      events.push("returned");
      return value;
    });
    expect(result).toEqual({
      ok: true,
      status: "issued",
      code: "MSR-DAY-4567",
      expiresOn: EXPIRES_ON,
    });
    expect(EXPIRES_ON).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(events).toEqual(["stored", "returned"]);
    expect(claimTrialPassUnderCap).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        clubId: "club-1",
        name: "خالد",
        mobile: "+966551234567",
        goal: "muscle",
        slot: "evening",
        code: "MSR-DAY-4567",
        locale: "ar",
      }),
      CAP,
    );
  });

  it("للجوال تذكرة محفوظة صالحة: يرجع رمزها ويومها وحدهما، بلا اسم ولا هدف ولا وقت", async () => {
    const stored = { ...HELD, name: "اسم محفوظ", trialGoal: "muscle", createdAt: PAST };
    findTrialPass.mockResolvedValueOnce(stored);
    const result = await captureTrialLead(TRIAL, IP);
    expect(result).toEqual({
      ok: true,
      status: "existing",
      code: "MSR-DAY-4567",
      expiresOn: EXPIRES_ON,
    });
    expect(Object.keys(result).sort()).toEqual(["code", "expiresOn", "ok", "status"]);
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
  });

  it("طلب متزامن سبق إلى الحفظ: التذكرة المحفوظة ترجع «existing»", async () => {
    claimTrialPassUnderCap.mockResolvedValueOnce({ ...HELD, status: "existing" });
    expect(await captureTrialLead(TRIAL, IP)).toMatchObject({ status: "existing" });
  });

  it("للجوال تذكرة انتهت: لا رمز ولا تاريخ", async () => {
    findTrialPass.mockResolvedValueOnce({ ...HELD, expiresAt: PAST });
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, status: "expired" });
  });

  it("الترتيب: حدّا العنوان، ثم قراءة التذكرة، ثم حد الجوال، ثم الكتابة", async () => {
    await captureTrialLead(TRIAL, IP);
    expect(reserveLeadAddress).toHaveBeenCalledWith(IP, expect.any(Date));
    expect(reserveLeadMobile).toHaveBeenCalledWith("+966551234567", expect.any(Date));
    expect(order(reserveLeadAddress)).toBeLessThan(order(findTrialPass));
    expect(order(findTrialPass)).toBeLessThan(order(reserveLeadMobile));
    expect(order(reserveLeadMobile)).toBeLessThan(order(claimTrialPassUnderCap));
  });

  it("جوال غير صالح: لا رمز ولا صف ولا استهلاك من الحد", async () => {
    expect(await captureTrialLead({ ...TRIAL, mobile: "123" }, IP)).toEqual({
      ok: false,
      reason: "mobile",
    });
    expect(reserveLeadAddress).not.toHaveBeenCalled();
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
  });

  it("حد الجوال متجاوز وللجوال تذكرة: ترجع تذكرته ولا يُستهلك من حده", async () => {
    reserveLeadMobile.mockResolvedValue("limited");
    findTrialPass.mockResolvedValueOnce(HELD);
    expect(await captureTrialLead(TRIAL, IP)).toMatchObject({
      status: "existing",
      code: "MSR-DAY-4567",
    });
    expect(reserveLeadMobile).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("حد الجوال متجاوز ولا تذكرة: لا صف ولا رمز يدّعي تسجيلًا", async () => {
    reserveLeadMobile.mockResolvedValue("limited");
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith("lead.rate_limited", { kind: "trial" });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("حد العنوان متجاوز: لا قراءة ولا كتابة، ولو كانت للجوال تذكرة", async () => {
    reserveLeadAddress.mockResolvedValue("limited");
    findTrialPass.mockResolvedValue(HELD);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(findTrialPass).not.toHaveBeenCalled();
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith("lead.rate_limited", { kind: "trial" });
  });

  it("تعطّل المحدِّد حدث مستقل بمستوى خطأ، لا «حد متجاوز»", async () => {
    reserveLeadAddress.mockResolvedValue("unavailable");
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("lead.limiter_unavailable", { kind: "trial" });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("السقف اليومي للنادي: لا رمز، وحدث الخطأ مرة في الساعة على الأكثر", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    claimTrialPassUnderCap.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    storeContactLeadUnderCap.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(logger.error.mock.calls).toEqual([["lead.daily_cap_reached", { kind: "trial" }]]);
    vi.advanceTimersByTime(LEAD_DAILY_CAP_LOG_INTERVAL_MS);
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(logger.error).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenLastCalledWith("lead.daily_cap_reached", { kind: "contact" });
    findTrialPass.mockResolvedValueOnce(HELD);
    expect(await captureTrialLead(TRIAL, IP)).toMatchObject({ status: "existing" });
  });

  it("عطل القاعدة: لا رمز، والسجل بنوع الخطأ ورمزه فقط", async () => {
    const failure = Object.assign(new Error(`insert failed for ${TRIAL.name} +966551234567`), {
      code: "P1001",
    });
    claimTrialPassUnderCap.mockRejectedValueOnce(failure);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(logger.error).toHaveBeenCalledWith("lead.save_failed", {
      kind: "trial",
      errorName: "Error",
      errorCode: "P1001",
    });
    expect(logged()).not.toMatch(/خالد|4567|551234567/);
  });

  it("عطل المحدِّد نفسه أو غياب النادي لا يرمي", async () => {
    reserveLeadAddress.mockRejectedValueOnce(new Error("limiter down"));
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    oldestClubId.mockResolvedValueOnce(null);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPassUnderCap).not.toHaveBeenCalled();
    expect(logger.error.mock.calls.map(([event]) => event as string)).toEqual([
      "lead.save_failed",
      "lead.no_club",
    ]);
  });
});

describe("captureContactLead", () => {
  it("يحفظ قبل أن يعود للمتصفح", async () => {
    const stored = await captureContactLead(CONTACT, IP).then((value) => {
      events.push("returned");
      return value;
    });
    expect(stored).toBe(true);
    expect(events).toEqual(["stored", "returned"]);
    expect(storeContactLeadUnderCap).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        clubId: "club-1",
        name: "سارة الحربي",
        mobile: "+966559876543",
        interest: "rehab",
        message: "إصابة في الركبة",
      }),
      CAP,
    );
    expect(reserveLeadMobile).toHaveBeenCalledWith("+966559876543", expect.any(Date));
  });

  it("حملة الزائر تُمرَّر إلى الحفظ في الاستفسار والتجربة", async () => {
    const touch = { values: { utm_campaign: "x" }, at: 1 };
    const attribution = { first: touch, last: touch };
    await captureContactLead(CONTACT, IP, attribution);
    await captureTrialLead(TRIAL, IP, attribution);
    const withCampaign = expect.objectContaining({ attribution }) as unknown;
    expect(storeContactLeadUnderCap).toHaveBeenCalledWith(expect.anything(), withCampaign, CAP);
    expect(claimTrialPassUnderCap).toHaveBeenCalledWith(expect.anything(), withCampaign, CAP);
  });

  it("جوال لا يُقرأ: الاستفسار يُحفظ بلا جوال", async () => {
    expect(await captureContactLead({ ...CONTACT, mobile: "x12" }, IP)).toBe(true);
    expect(storeContactLeadUnderCap).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: "سارة الحربي", mobile: null }),
      expect.anything(),
    );
  });

  it("بلا جوال: الحد على العنوان وحده", async () => {
    await captureContactLead({ ...CONTACT, mobile: "" }, IP);
    expect(reserveLeadAddress).toHaveBeenCalledWith(IP, expect.any(Date));
    expect(reserveLeadMobile).not.toHaveBeenCalled();
  });

  it("مدخل مرفوض أو حد متجاوز أو عطل: false بلا رمي، ولا شيء مما كُتب في السجل", async () => {
    expect(await captureContactLead({ ...CONTACT, interest: "boxing" }, IP)).toBe(false);
    expect(logger.warn).toHaveBeenLastCalledWith("lead.rejected", { kind: "contact" });
    reserveLeadAddress.mockResolvedValueOnce("limited");
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    reserveLeadMobile.mockResolvedValueOnce("limited");
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(storeContactLeadUnderCap).not.toHaveBeenCalled();
    storeContactLeadUnderCap.mockRejectedValueOnce(new Error(`${CONTACT.name} ${CONTACT.message}`));
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(storeContactLeadUnderCap).toHaveBeenCalledTimes(1);
    expect(logged()).not.toMatch(/سارة|الركبة|9876543/);
  });
});
