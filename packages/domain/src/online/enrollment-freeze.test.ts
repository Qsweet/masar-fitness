import { describe, expect, it } from "vitest";
import {
  closeDigitalFreeze,
  digitalFreezeEndsAt,
  digitalFreezeState,
  effectiveDigitalExpiry,
  parseDigitalFreezeDays,
} from "./enrollment-freeze";
import {
  canOpenDigitalProgram,
  decideDigitalFreezeStart,
  isDigitalEnrollmentActive,
} from "./enrollment-state";

const DAY = 86_400_000;
const START = new Date("2026-12-01T09:30:15.123Z");
const at = (days: number, ms = 0) => new Date(START.getTime() + days * DAY + ms);
const OPEN = { requestedDays: 7, startedAt: START, endedAt: null };
/** اشتراك بقي منه يومان لحظة التجميد. */
const FACTS = {
  grantedAt: at(-40),
  expiresAt: at(2),
  orderStatus: "fulfilled",
  freeze: OPEN,
} as const;

describe("تجميد يلا ستارت", () => {
  it("المدد المسموحة 7 و14 وحدهما", () => {
    expect(parseDigitalFreezeDays("7")).toBe(7);
    expect(parseDigitalFreezeDays("14")).toBe(14);
    for (const value of ["", "0", "07", "7.0", "8", "30", "-7"]) {
      expect(parseDigitalFreezeDays(value)).toBeNull();
    }
  });

  it("الحالة تتغير عند انقضاء المدة تمامًا", () => {
    expect(digitalFreezeState(null, START)).toBe("none");
    expect(digitalFreezeState(OPEN, at(7, -1))).toBe("active");
    expect(digitalFreezeState(OPEN, at(7))).toBe("elapsed");
    expect(digitalFreezeState({ ...OPEN, endedAt: at(3) }, at(4))).toBe("ended");
    expect(digitalFreezeEndsAt(OPEN)).toEqual(at(7));
  });

  it("الرصيد = المنقضي فعلًا بالمللي ثانية، بحد أقصى المدة المطلوبة", () => {
    expect(closeDigitalFreeze(OPEN, at(3, 17))).toEqual({
      endedAt: at(3, 17),
      creditedMs: 3 * DAY + 17,
      automatic: false,
    });
    expect(closeDigitalFreeze(OPEN, at(90))).toEqual({
      endedAt: at(7),
      creditedMs: 7 * DAY,
      automatic: true,
    });
    expect(closeDigitalFreeze(OPEN, at(0, -500))).toMatchObject({ endedAt: START, creditedMs: 0 });
  });

  it("النهاية الفعلية تشمل المفتوح ولا تحسب المغلق مرتين", () => {
    expect(effectiveDigitalExpiry(at(2), null, at(1))).toEqual(at(2));
    expect(effectiveDigitalExpiry(at(2), OPEN, at(5))).toEqual(at(7));
    expect(effectiveDigitalExpiry(at(2), OPEN, at(60))).toEqual(at(9));
    expect(effectiveDigitalExpiry(at(5), { ...OPEN, endedAt: at(3) }, at(60))).toEqual(at(5));
  });

  it("المجمَّد اشتراكه سارٍ وبرنامجه مغلق ولو مرّت النهاية القديمة", () => {
    expect(isDigitalEnrollmentActive(FACTS, at(5))).toBe(true);
    expect(canOpenDigitalProgram(FACTS, at(5))).toBe(false);
  });

  it("من لم يضغط استئناف يعود برنامجه وحده بأيامه الباقية ثم ينتهي", () => {
    expect(canOpenDigitalProgram(FACTS, at(7))).toBe(true);
    expect(canOpenDigitalProgram(FACTS, at(9, -1))).toBe(true);
    expect(isDigitalEnrollmentActive(FACTS, at(9))).toBe(false);
  });

  it("مرة واحدة: التكرار أثناءه إعادة، وغيره رفض", () => {
    const decide = (freeze: typeof OPEN | { endedAt: Date } | null, days: 7 | 14, now: Date) =>
      decideDigitalFreezeStart(
        { ...FACTS, expiresAt: at(30), freeze: freeze && { ...OPEN, ...freeze } },
        days,
        now,
      );
    const used = { ok: false, error: { reason: "digital_freeze.already_used" } };
    expect(decide(null, 14, START)).toEqual({ ok: true, value: "start" });
    expect(decide(OPEN, 7, at(1))).toEqual({ ok: true, value: "replay" });
    expect(decide(OPEN, 14, at(1))).toMatchObject(used);
    expect(decide(OPEN, 7, at(8))).toMatchObject(used);
    expect(decide({ endedAt: at(3) }, 7, at(4))).toMatchObject(used);
  });

  it("لا تجميد لاشتراك منتهٍ أو طلب مسترد", () => {
    const refused = { ok: false, error: { reason: "digital_freeze.enrollment_inactive" } };
    const facts = { ...FACTS, freeze: null };
    expect(decideDigitalFreezeStart(facts, 7, at(2))).toMatchObject(refused);
    expect(decideDigitalFreezeStart({ ...facts, orderStatus: "refunded" }, 7, START)).toMatchObject(
      refused,
    );
  });
});
