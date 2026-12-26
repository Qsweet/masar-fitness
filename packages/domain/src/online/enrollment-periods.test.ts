import { describe, expect, it } from "vitest";
import {
  currentDigitalPeriod,
  digitalAccountEnd,
  remainingDigitalMs,
  renewedDigitalEnd,
  unusedDigitalMs,
  type DigitalPeriod,
} from "./enrollment-periods";

const DAY = 86_400_000;
const ORIGIN = Date.parse("2026-01-01T00:00:00Z");
const day = (value: number) => new Date(ORIGIN + value * DAY);
const days = (date: Date | null) => (date === null ? null : (date.getTime() - ORIGIN) / DAY);

function period(
  orderId: string,
  paidDay: number,
  accessDays: number,
  rest: Partial<Pick<DigitalPeriod, "freeze" | "refund">> = {},
): DigitalPeriod {
  const grantedAt = day(paidDay);
  return { orderId, grantedAt, accessMs: accessDays * DAY, freeze: null, refund: null, ...rest };
}

const frozen = (startedDay: number, requestedDays: number, endedDay: number | null) => ({
  requestedDays,
  startedAt: day(startedDay),
  endedAt: endedDay === null ? null : day(endedDay),
});
const cut = (at: number, removed: number) => ({ at: day(at), removedMs: removed * DAY });

const TWO = [period("a", 0, 90), period("b", 30, 30)];
const FIRST_REFUNDED = [period("a", 0, 90, { refund: cut(40, 50) }), period("b", 30, 30)];

describe("نهاية الحساب", () => {
  it.each<[string, DigitalPeriod[], number]>([
    ["اشتراك واحد", [period("a", 0, 90)], 90],
    ["تجديد مبكر بمدة أخرى", TWO, 120],
    ["تجديدان متتابعان", [...TWO, period("c", 30, 30)], 150],
    ["بعد الانتهاء تبدأ من الدفع", [period("a", 0, 30), period("b", 50, 30)], 80],
    ["ترتيب القائمة لا يغيّر النتيجة", [...TWO].reverse(), 120],
    [
      "تجميد مغلق ثم تجديد",
      [period("a", 0, 90, { freeze: frozen(10, 14, 24) }), period("b", 60, 30)],
      134,
    ],
    ["استرداد الأول يقدّم الثاني", FIRST_REFUNDED, 70],
  ])("%s", (_title, periods, end) => {
    expect(days(digitalAccountEnd(periods, day(200)))).toBe(end);
  });

  it("تجديد أثناء تجميد قائم: النهاية المخزَّنة قبل الرصيد، والإغلاق يضيفه مرة واحدة", () => {
    // ينتهي في اليوم 30، وجُمّد في 28 أربعة عشر يومًا، وجُدّد في اليوم 40 والتجميد قائم
    const open = [period("a", 0, 30, { freeze: frozen(28, 14, null) }), period("b", 40, 30)];
    expect(days(digitalAccountEnd(open, day(40)))).toBe(60);
    const closed = [period("a", 0, 30, { freeze: frozen(28, 14, 42) }), period("b", 40, 30)];
    expect(days(digitalAccountEnd(closed, day(42)))).toBe(74);
  });

  it("ربط متأخر يعطي نهاية الربط عند الدفع، ولو جُدّد الحساب بينهما", () => {
    const periods = [period("a", 0, 90), period("late", 100, 30), period("c", 110, 30)];
    expect(days(digitalAccountEnd(periods, day(200)))).toBe(160);
    expect(digitalAccountEnd([], day(0))).toBeNull();
  });
});

describe("النهاية المعروضة قبل الدفع", () => {
  const shown = (list: DigitalPeriod[], at: number, freeze = list[0]?.freeze ?? null) =>
    days(renewedDigitalEnd({ periods: list, freeze }, 30 * DAY, day(at)));

  it("الباقي وبعده المدة الجديدة، والمنتهي من الآن، والمجمَّد برصيده حتى الآن", () => {
    expect(shown(TWO, 40)).toBe(150);
    expect(shown([period("a", 0, 30)], 50)).toBe(80);
    expect(shown([period("a", 0, 90, { freeze: frozen(10, 14, null) })], 15)).toBe(125);
  });
});

describe("الاسترداد الكلي", () => {
  const unused = (orderId: string, at: number, list = TWO) => {
    const expiresAt = digitalAccountEnd(list, day(at)) ?? day(0);
    const remaining = remainingDigitalMs({ expiresAt, freeze: null }, day(at));
    return unusedDigitalMs(list, orderId, remaining, day(at)) / DAY;
  };

  it.each([
    ["a", 40, 50],
    ["b", 40, 30],
    ["b", 100, 20],
    ["a", 100, 0],
    ["a", 200, 0],
    ["غير موجود", 40, 0],
  ])("الطلب %s في اليوم %i يسقط %i يومًا", (orderId, at, expected) => {
    expect(unused(orderId, at)).toBe(expected);
  });

  it("المسترد لا يُحسب له باقٍ حين يُسترد الآخر بعده", () => {
    expect(unused("b", 50, FIRST_REFUNDED)).toBe(20);
  });

  it("أيام التجميد ليست وصولًا مستهلكًا", () => {
    const list = [period("a", 0, 90, { freeze: frozen(2, 14, 16) }), period("b", 30, 30)];
    expect(unused("a", 16, list)).toBe(88);
  });
});

describe("المدة الجارية", () => {
  const current = (remainingDays: number, list = TWO) =>
    currentDigitalPeriod(list, remainingDays * DAY, day(0))?.orderId;

  it.each([
    [120, "a"],
    [31, "a"],
    [30, "b"],
    [1, "b"],
  ])("باقٍ %i يومًا ⇒ %s", (remaining, expected) => {
    expect(current(remaining)).toBe(expected);
  });

  it("المسترد ليس جاريًا، والباقي الزائد لأول مدة قائمة", () => {
    expect(current(30, FIRST_REFUNDED)).toBe("b");
    expect(current(999, FIRST_REFUNDED)).toBe("b");
    expect(currentDigitalPeriod([], 0, day(0))).toBeNull();
  });
});
