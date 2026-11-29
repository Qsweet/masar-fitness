import { describe, expect, it } from "vitest";
import {
  clubMonthStart,
  DEFAULT_GENERATION_SETTINGS,
  formatUsdCents,
  isCapCents,
  isWeeklyCadence,
  pipelineState,
  remainingCents,
} from "./generation";

describe("عرض التكلفة", () => {
  it("السنتات بالدولار للعرض بلا كسور عشرية في الحساب", () => {
    expect(formatUsdCents(15_000)).toBe("$150.00");
    expect(formatUsdCents(1_234_505)).toBe("$12,345.05");
    expect(formatUsdCents(7)).toBe("$0.07");
  });
});

describe("سقف خط التوليد ووتيرته", () => {
  it("الافتراضي ميزانية المالك: 150 دولارًا شهريًا و3 مسودات أسبوعيًا", () => {
    expect(DEFAULT_GENERATION_SETTINGS).toEqual({
      monthlyCapCents: 15_000,
      weeklyCadence: 3,
      includeEnglish: false,
    });
  });

  it("السقف عدد صحيح لا يتجاوز الميزانية، والوتيرة 1–7", () => {
    expect(isCapCents(15_000)).toBe(true);
    expect(isCapCents(0)).toBe(true);
    expect(isCapCents(15_001)).toBe(false);
    expect(isCapCents(99.5)).toBe(false);
    expect(isWeeklyCadence(0)).toBe(false);
    expect(isWeeklyCadence(7)).toBe(true);
    expect(isWeeklyCadence(8)).toBe(false);
  });

  it("بلا مفتاح مطفأ، وعند السقف متوقف", () => {
    expect(pipelineState({ keyConfigured: false, capCents: 15_000, spentCents: 0 })).toBe("no_key");
    expect(pipelineState({ keyConfigured: true, capCents: 15_000, spentCents: 15_000 })).toBe(
      "cap_reached",
    );
    expect(pipelineState({ keyConfigured: true, capCents: 15_000, spentCents: 14_999 })).toBe(
      "ready",
    );
    expect(remainingCents(15_000, 16_000)).toBe(0);
  });

  it("الشهر يبدأ بمنتصف ليل اليوم الأول بمنطقة النادي", () => {
    const start = clubMonthStart(new Date("2026-12-01T20:59:00Z"), "Asia/Riyadh");
    expect(start.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    const next = clubMonthStart(new Date("2026-11-30T21:00:00Z"), "Asia/Riyadh");
    expect(next.toISOString()).toBe("2026-11-30T21:00:00.000Z");
  });
});
