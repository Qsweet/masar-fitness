import { describe, expect, it } from "vitest";
import {
  ALL_FROM,
  ALL_TO,
  dayStart,
  hourField,
  hoursValues,
  parseDay,
  parseWeeklyHours,
  parseWindow,
  periodsOf,
  timeText,
  weekDays,
} from "./time-fields";

const COACH_DAY = { startMinute: 480, endMinute: 1500 };

describe("نافذة الوقت", () => {
  it("08:00 إلى 01:00 تعبر منتصف الليل، وتعود إلى الحقل كما كُتبت", () => {
    expect(parseWindow("08:00", "01:00")).toEqual(COACH_DAY);
    expect(timeText(COACH_DAY.startMinute)).toBe("08:00");
    expect(timeText(COACH_DAY.endMinute)).toBe("01:00");
  });

  it("وقت ناقص أو متساوٍ أو خارج الساعة ليس نافذة", () => {
    for (const [from, to] of [
      ["", "10:00"],
      ["10:00", ""],
      ["10:00", "10:00"],
      ["25:00", "10:00"],
    ] as const) {
      expect(parseWindow(from, to), `${from}-${to}`).toBeNull();
    }
  });
});

describe("ساعات الأسبوع من النموذج", () => {
  it("«كل الأيام» تملأ سبعة أيام وتغلب ما كُتب في يوم", () => {
    const { windows, invalid } = parseWeeklyHours({
      [ALL_FROM]: "08:00",
      [ALL_TO]: "01:00",
      [hourField("from", 0, 0)]: "10:00",
      [hourField("to", 0, 0)]: "11:00",
    });
    expect(invalid).toEqual([]);
    expect(windows).toEqual(
      Array.from({ length: 7 }, (_, weekday) => ({ weekday, ...COACH_DAY })),
    );
  });

  it("فترتان في يوم، ونصف الوقت يُسمّى حقله، والفارغ لا يُضاف", () => {
    const parsed = parseWeeklyHours({
      [hourField("from", 1, 0)]: "08:00",
      [hourField("to", 1, 0)]: "12:00",
      [hourField("from", 1, 1)]: "16:00",
      [hourField("to", 1, 1)]: "20:00",
      [hourField("from", 5, 0)]: "15:00",
    });
    expect(parsed.windows).toEqual([
      { weekday: 1, startMinute: 480, endMinute: 720 },
      { weekday: 1, startMinute: 960, endMinute: 1200 },
    ]);
    expect(parsed.invalid).toEqual([hourField("from", 5, 0)]);
  });

  it("الذهاب والعودة لا يفقدان فترة، ولو زادت على فترتين", () => {
    const windows = [0, 1, 2].map((index) => ({
      weekday: 3,
      startMinute: 480 + index * 180,
      endMinute: 600 + index * 180,
    }));
    expect(periodsOf(windows)).toBe(3);
    expect(parseWeeklyHours(hoursValues(windows)).windows).toEqual(windows);
  });
});

describe("أيام الجدول", () => {
  it("اليوم من الرابط: التاريخ القائم وحده", () => {
    expect(parseDay("2027-02-28")).toBe("2027-02-28");
    for (const bad of ["2027-02-30", "2027-2-1", "x", undefined, ["2027-02-28"]]) {
      expect(parseDay(bad)).toBeNull();
    }
  });

  it("الأسبوع من الأحد، واليوم يبدأ بساعة الرياض", () => {
    expect(weekDays("2027-01-13")).toEqual([
      "2027-01-10",
      "2027-01-11",
      "2027-01-12",
      "2027-01-13",
      "2027-01-14",
      "2027-01-15",
      "2027-01-16",
    ]);
    expect(dayStart("2027-01-13").toISOString()).toBe("2027-01-12T21:00:00.000Z");
  });
});
