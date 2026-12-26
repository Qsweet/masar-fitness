import { describe, expect, it } from "vitest";
import {
  isTrialOpen,
  parseTrialDays,
  trialConversionPercent,
  trialEndingNoticeAt,
  trialEndsAt,
} from "./trial";

const START = new Date("2026-10-07T09:30:00Z");

describe("مدة التجربة", () => {
  it.each(["1", "3", "7"])("%s ضمن الحدود", (value) => {
    expect(parseTrialDays(value)).toBe(Number(value));
  });

  it.each(["", "0", "8", "30", "-1", "3.5", "3 ", "ثلاثة"])("«%s» يبقي التجربة مغلقة", (value) => {
    expect(parseTrialDays(value)).toBeNull();
  });

  it("تنتهي بعد أيام كاملة من البدء، ولحظة النهاية خارجها", () => {
    const expiresAt = trialEndsAt(START, 3);
    expect(expiresAt).toEqual(new Date("2026-10-10T09:30:00Z"));
    expect(isTrialOpen({ expiresAt }, new Date(expiresAt.getTime() - 1))).toBe(true);
    expect(isTrialOpen({ expiresAt }, expiresAt)).toBe(false);
  });

  it("رسالة قرب النهاية قبلها بيوم، ولليوم الواحد بست ساعات", () => {
    expect(trialEndingNoticeAt(trialEndsAt(START, 3), 3)).toEqual(new Date("2026-10-09T09:30:00Z"));
    expect(trialEndingNoticeAt(trialEndsAt(START, 1), 1)).toEqual(new Date("2026-10-08T03:30:00Z"));
  });
});

describe("نسبة التحويل", () => {
  it("بخانة عشرية، ولا نسبة بلا تجارب", () => {
    expect(trialConversionPercent(1, 3)).toBe(33.3);
    expect(trialConversionPercent(2, 2)).toBe(100);
    expect(trialConversionPercent(0, 5)).toBe(0);
    expect(trialConversionPercent(0, 0)).toBeNull();
  });
});
