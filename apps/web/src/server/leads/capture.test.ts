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
interface Pass {
  id: string;
  code: string;
  expiresAt: Date;
  status?: "issued" | "existing";
}
const claimTrialPass = vi.fn<(db: unknown, input: unknown) => Promise<Pass>>(() => {
  events.push("stored");
  return Promise.resolve({
    id: "lead-1",
    code: "MSR-DAY-4567",
    expiresAt: FUTURE,
    status: "issued",
  });
});
const findTrialPass = vi.fn<(db: unknown, clubId: string, mobile: string) => Promise<Pass | null>>(
  () => Promise.resolve(null),
);
const storeContactLead = vi.fn<(db: unknown, input: unknown) => Promise<{ id: string }>>(() => {
  events.push("stored");
  return Promise.resolve({ id: "lead-2" });
});
const countLeadsSince = vi.fn<(db: unknown, clubId: string, since: Date) => Promise<number>>(() =>
  Promise.resolve(0),
);
const oldestClubId = vi.fn((): Promise<string | null> => Promise.resolve("club-1"));
vi.mock("@masar/db", () => ({
  claimTrialPass,
  countLeadsSince,
  findTrialPass,
  oldestClubId,
  storeContactLead,
}));
vi.mock("../db", () => ({ getDb: () => ({}) }));
type Decision = "allowed" | "limited" | "unavailable";
const reserveLeadSubmit = vi.fn<
  (ip: string, mobile: string | null, now: Date) => Promise<Decision>
>(() => Promise.resolve("allowed"));
vi.mock("./throttle", () => ({ reserveLeadSubmit }));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ logger }));

const { captureContactLead, captureTrialLead } = await import("./capture");
const { LEAD_DAILY_CAP_PER_CLUB } = await import("@/config/leads");

const UNSAVED = { ok: true, status: "unsaved" };

function logged(): string {
  return JSON.stringify([...logger.warn.mock.calls, ...logger.error.mock.calls]);
}

beforeEach(() => {
  events.length = 0;
  vi.clearAllMocks();
  oldestClubId.mockResolvedValue("club-1");
  reserveLeadSubmit.mockResolvedValue("allowed");
  countLeadsSince.mockResolvedValue(0);
  findTrialPass.mockResolvedValue(null);
});

describe("captureTrialLead", () => {
  it("يحفظ الصف برمزه ثم يرجع الرمز نفسه ونهاية صلاحيته", async () => {
    const result = await captureTrialLead(TRIAL, IP).then((value) => {
      events.push("returned");
      return value;
    });
    expect(result).toEqual({
      ok: true,
      status: "issued",
      code: "MSR-DAY-4567",
      expiresAt: FUTURE.toISOString(),
    });
    expect(events).toEqual(["stored", "returned"]);
    expect(claimTrialPass).toHaveBeenCalledWith(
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
    );
  });

  it("للجوال تذكرة محفوظة صالحة: ترجع هي نفسها", async () => {
    claimTrialPass.mockResolvedValueOnce({
      id: "lead-0",
      code: "MSR-DAY-4567",
      expiresAt: FUTURE,
      status: "existing",
    });
    expect(await captureTrialLead(TRIAL, IP)).toEqual({
      ok: true,
      status: "existing",
      code: "MSR-DAY-4567",
      expiresAt: FUTURE.toISOString(),
    });
  });

  it("للجوال تذكرة انتهت: لا رمز", async () => {
    claimTrialPass.mockResolvedValueOnce({
      id: "lead-0",
      code: "MSR-DAY-4567",
      expiresAt: PAST,
      status: "existing",
    });
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, status: "expired" });
  });

  it("الحد يُفحص بالعنوان والجوال الموحَّد قبل أي كتابة", async () => {
    await captureTrialLead(TRIAL, IP);
    expect(reserveLeadSubmit).toHaveBeenCalledWith(IP, "+966551234567", expect.any(Date));
    expect(reserveLeadSubmit.mock.invocationCallOrder[0]).toBeLessThan(
      claimTrialPass.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("جوال غير صالح: لا رمز ولا صف ولا استهلاك من الحد", async () => {
    expect(await captureTrialLead({ ...TRIAL, mobile: "123" }, IP)).toEqual({
      ok: false,
      reason: "mobile",
    });
    expect(reserveLeadSubmit).not.toHaveBeenCalled();
    expect(claimTrialPass).not.toHaveBeenCalled();
  });

  it("تجاوز الحد: لا صف ولا رمز يدّعي تسجيلًا", async () => {
    reserveLeadSubmit.mockResolvedValue("limited");
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPass).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith("lead.rate_limited", { kind: "trial" });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("تعطّل المحدِّد حدث مستقل بمستوى خطأ، لا «حد متجاوز»", async () => {
    reserveLeadSubmit.mockResolvedValue("unavailable");
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPass).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("lead.limiter_unavailable", { kind: "trial" });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("السقف اليومي للنادي: لا كتابة وحدث خطأ، وتذكرة محفوظة من قبل تُقرأ وترجع", async () => {
    countLeadsSince.mockResolvedValue(LEAD_DAILY_CAP_PER_CLUB);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPass).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("lead.daily_cap_reached", { kind: "trial" });
    findTrialPass.mockResolvedValueOnce({ id: "lead-0", code: "MSR-DAY-4567", expiresAt: FUTURE });
    expect(await captureTrialLead(TRIAL, IP)).toMatchObject({ status: "existing" });
    expect(claimTrialPass).not.toHaveBeenCalled();
    countLeadsSince.mockResolvedValue(LEAD_DAILY_CAP_PER_CLUB - 1);
    expect(await captureTrialLead(TRIAL, IP)).toMatchObject({ status: "issued" });
  });

  it("عطل القاعدة: لا رمز، والسجل بنوع الخطأ ورمزه فقط", async () => {
    const failure = Object.assign(new Error(`insert failed for ${TRIAL.name} +966551234567`), {
      code: "P1001",
    });
    claimTrialPass.mockRejectedValueOnce(failure);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(logger.error).toHaveBeenCalledWith("lead.save_failed", {
      kind: "trial",
      errorName: "Error",
      errorCode: "P1001",
    });
    expect(logged()).not.toMatch(/خالد|4567|551234567/);
  });

  it("عطل المحدِّد نفسه أو غياب النادي لا يرمي", async () => {
    reserveLeadSubmit.mockRejectedValueOnce(new Error("limiter down"));
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    oldestClubId.mockResolvedValueOnce(null);
    expect(await captureTrialLead(TRIAL, IP)).toEqual(UNSAVED);
    expect(claimTrialPass).not.toHaveBeenCalled();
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
    expect(storeContactLead).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        clubId: "club-1",
        name: "سارة الحربي",
        mobile: "+966559876543",
        interest: "rehab",
        message: "إصابة في الركبة",
      }),
    );
  });

  it("جوال لا يُقرأ: الاستفسار يُحفظ بلا جوال", async () => {
    expect(await captureContactLead({ ...CONTACT, mobile: "x12" }, IP)).toBe(true);
    expect(storeContactLead).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ name: "سارة الحربي", mobile: null }),
    );
  });

  it("السقف اليومي للنادي: لا يُحفظ الاستفسار وحدث خطأ", async () => {
    countLeadsSince.mockResolvedValue(LEAD_DAILY_CAP_PER_CLUB);
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(storeContactLead).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("lead.daily_cap_reached", { kind: "contact" });
  });

  it("بلا جوال: الحد على العنوان وحده", async () => {
    await captureContactLead({ ...CONTACT, mobile: "" }, IP);
    expect(reserveLeadSubmit).toHaveBeenCalledWith(IP, null, expect.any(Date));
  });

  it("مدخل مرفوض أو حد متجاوز أو عطل: false بلا رمي، ولا شيء مما كُتب في السجل", async () => {
    expect(await captureContactLead({ ...CONTACT, interest: "boxing" }, IP)).toBe(false);
    expect(logger.warn).toHaveBeenLastCalledWith("lead.rejected", { kind: "contact" });
    reserveLeadSubmit.mockResolvedValueOnce("limited");
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    storeContactLead.mockRejectedValueOnce(new Error(`${CONTACT.name} ${CONTACT.message}`));
    expect(await captureContactLead(CONTACT, IP)).toBe(false);
    expect(storeContactLead).toHaveBeenCalledTimes(1);
    expect(logged()).not.toMatch(/سارة|الركبة|9876543/);
  });
});
