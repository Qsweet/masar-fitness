import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * ترتيب الحفظ وسلوك الفشل (القرار 162) بلا قاعدة: الصف يُكتب قبل أن يرجع الرمز، وأي عطل لا يحجب الرمز
 * ولا واتساب عن الزائر، ولا يدخل السجل شيء مما كتبه.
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
type Store = (db: unknown, input: unknown) => Promise<{ id: string }>;
const storeTrialLead = vi.fn<Store>(() => {
  events.push("stored");
  return Promise.resolve({ id: "lead-1" });
});
const storeContactLead = vi.fn<Store>(() => {
  events.push("stored");
  return Promise.resolve({ id: "lead-2" });
});
const oldestClubId = vi.fn((): Promise<string | null> => Promise.resolve("club-1"));
vi.mock("@masar/db", () => ({ oldestClubId, storeContactLead, storeTrialLead }));
vi.mock("../db", () => ({ getDb: () => ({}) }));
type Decision = "allowed" | "limited" | "unavailable";
const reserveLeadSubmit = vi.fn<
  (ip: string, mobile: string | null, now: Date) => Promise<Decision>
>(() => Promise.resolve("allowed"));
vi.mock("./throttle", () => ({ reserveLeadSubmit }));
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("../logger", () => ({ logger }));

const { captureContactLead, captureTrialLead } = await import("./capture");

function logged(): string {
  return JSON.stringify([...logger.warn.mock.calls, ...logger.error.mock.calls]);
}

beforeEach(() => {
  events.length = 0;
  vi.clearAllMocks();
  oldestClubId.mockResolvedValue("club-1");
  reserveLeadSubmit.mockResolvedValue("allowed");
});

describe("captureTrialLead", () => {
  it("يحفظ الصف برمزه ثم يرجع الرمز نفسه", async () => {
    const result = await captureTrialLead(TRIAL, IP).then((value) => {
      events.push("returned");
      return value;
    });
    expect(result).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(events).toEqual(["stored", "returned"]);
    expect(storeTrialLead).toHaveBeenCalledWith(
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

  it("الحد يُفحص بالعنوان والجوال الموحَّد قبل أي كتابة", async () => {
    await captureTrialLead(TRIAL, IP);
    expect(reserveLeadSubmit).toHaveBeenCalledWith(IP, "+966551234567", expect.any(Date));
    expect(reserveLeadSubmit.mock.invocationCallOrder[0]).toBeLessThan(
      storeTrialLead.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("جوال غير صالح: لا رمز ولا صف ولا استهلاك من الحد", async () => {
    expect(await captureTrialLead({ ...TRIAL, mobile: "123" }, IP)).toEqual({
      ok: false,
      reason: "mobile",
    });
    expect(reserveLeadSubmit).not.toHaveBeenCalled();
    expect(storeTrialLead).not.toHaveBeenCalled();
  });

  it("تجاوز الحد: لا يُحفظ صف، والزائر يأخذ رمزه", async () => {
    reserveLeadSubmit.mockResolvedValue("limited");
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(storeTrialLead).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith("lead.rate_limited", { kind: "trial" });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("تعطّل المحدِّد حدث مستقل بمستوى خطأ، لا «حد متجاوز»", async () => {
    reserveLeadSubmit.mockResolvedValue("unavailable");
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(storeTrialLead).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith("lead.limiter_unavailable", { kind: "trial" });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("عطل القاعدة: الزائر يأخذ رمزه، والسجل بنوع الخطأ ورمزه فقط", async () => {
    const failure = Object.assign(new Error(`insert failed for ${TRIAL.name} +966551234567`), {
      code: "P1001",
    });
    storeTrialLead.mockRejectedValueOnce(failure);
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(logger.error).toHaveBeenCalledWith("lead.save_failed", {
      kind: "trial",
      errorName: "Error",
      errorCode: "P1001",
    });
    expect(logged()).not.toMatch(/خالد|4567|551234567/);
  });

  it("عطل المحدِّد نفسه أو غياب النادي لا يرمي", async () => {
    reserveLeadSubmit.mockRejectedValueOnce(new Error("limiter down"));
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, code: "MSR-DAY-4567" });
    oldestClubId.mockResolvedValueOnce(null);
    expect(await captureTrialLead(TRIAL, IP)).toEqual({ ok: true, code: "MSR-DAY-4567" });
    expect(storeTrialLead).not.toHaveBeenCalled();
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
