import { describe, expect, it } from "vitest";
import {
  clockOffset,
  countdownParts,
  countdownUrgency,
  MS_PER_DAY,
  remainingMs,
  URGENT_WINDOW_MS,
} from "./countdown";

const RIYADH = "Asia/Riyadh";
const HOUR = 3_600_000;
const MINUTE = 60_000;
const SECOND = 1_000;

describe("العدّاد التنازلي", () => {
  it("يقسم المتبقي أيامًا وساعات ودقائق وثواني بلا تقريب إلى الأعلى", () => {
    const ms = 2 * MS_PER_DAY + 3 * HOUR + 4 * MINUTE + 5 * SECOND + 999;
    expect(countdownParts(ms)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 });
  });

  it("المتبقي لا يقل عن صفر، والسالب أصفار", () => {
    const end = new Date("2026-12-01T00:00:00Z");
    expect(remainingMs(end, new Date("2026-12-01T00:00:01Z"))).toBe(0);
    expect(countdownParts(-5)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });

  it("الحد: قبل النهاية بمللي ثانية يبقى 1، وعندها صفر", () => {
    const end = new Date("2026-12-01T12:00:00.000Z");
    expect(remainingMs(end, new Date("2026-12-01T11:59:59.999Z"))).toBe(1);
    expect(remainingMs(end, end)).toBe(0);
  });
});

describe("الإلحاح في آخر 24 ساعة بتوقيت الرياض", () => {
  // 2026-12-01 21:00 بتوقيت الرياض (UTC+3) = 18:00Z
  const end = new Date("2026-12-01T18:00:00Z");

  it("قبل آخر 24 ساعة لا إلحاح، وعند 24 ساعة تمامًا يبدأ", () => {
    expect(countdownUrgency(end, new Date(end.getTime() - URGENT_WINDOW_MS - 1), RIYADH)).toBe(
      "none",
    );
    expect(countdownUrgency(end, new Date(end.getTime() - URGENT_WINDOW_MS), RIYADH)).toBe(
      "tomorrow",
    );
  });

  it("«اليوم» حين تكون النهاية في يوم الآن نفسه على ساعة الرياض لا UTC", () => {
    // 00:30 الرياض في 1 ديسمبر = 21:30Z في 30 نوفمبر: يوم UTC مختلف ويوم الرياض نفسه
    expect(countdownUrgency(end, new Date("2026-11-30T21:30:00Z"), RIYADH)).toBe("today");
    // 23:30 الرياض في 30 نوفمبر: النهاية غدًا
    expect(countdownUrgency(end, new Date("2026-11-30T20:30:00Z"), RIYADH)).toBe("tomorrow");
  });

  it("نهاية عند منتصف الليل تُعدّ في اليوم الذي قبله", () => {
    const midnight = new Date("2026-12-01T21:00:00Z"); // 00:00 الرياض في 2 ديسمبر
    expect(countdownUrgency(midnight, new Date("2026-12-01T10:00:00Z"), RIYADH)).toBe("today");
  });

  it("بعد النهاية لا إلحاح", () => {
    expect(countdownUrgency(end, end, RIYADH)).toBe("none");
  });
});

describe("فرق ساعة المتصفح", () => {
  it("الفرق الصغير يُهمل، وساعة متأخرة كثيرًا تُقدَّم", () => {
    expect(clockOffset(1_000_000, 1_000_000 - 3 * SECOND)).toBe(0);
    expect(clockOffset(1_000_000, 1_000_000 - 2 * HOUR)).toBe(2 * HOUR);
  });

  it("لحظة خادم قديمة (الرجوع أو حمولة مخزَّنة) لا تُرجع «الآن» فلا يُعرض وقت أكثر مما بقي", () => {
    expect(clockOffset(1_000_000, 1_000_000 + 2 * HOUR)).toBe(0);
  });
});
