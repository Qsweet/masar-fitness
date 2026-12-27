import { describe, expect, it } from "vitest";
import {
  checkAutoSlots,
  diffAutoSlots,
  isInsideHours,
  plannedAutoSlots,
  type AutoSlotRules,
  type StandingSlot,
} from "./auto-schedule";
import type { CoachAvailability, WeeklyWindow } from "./availability";
import { clubMoment } from "./club-time";
import { PUBLISHED_HOURS, VENUE } from "./venue-fixtures";

/** القرار 189. الثلاثاء 12 يناير 2027، العاشرة صباحًا في الرياض. الخميس 14، والجمعة 15. */
const NOW = new Date("2027-01-12T07:00:00Z");
const FRIDAY = 5;

/** كل الأيام إلا الجمعة. */
function week(startMinute: number, endMinute: number): WeeklyWindow[] {
  return [0, 1, 2, 3, 4, 5, 6]
    .filter((weekday) => weekday !== FRIDAY)
    .map((weekday) => ({ weekday, startMinute, endMinute }));
}

const MORNING = week(480, 1020);
const EVENING = week(960, 1500);

function rules(
  hours: readonly WeeklyWindow[],
  exceptions: CoachAvailability["exceptions"] = [],
  over: Partial<AutoSlotRules> = {},
): AutoSlotRules {
  return {
    category: "personal_training",
    minutes: 60,
    capacity: 1,
    coachActive: true,
    venue: VENUE,
    availability: { hours, exceptions },
    ...over,
  };
}

/** «2027-01-14 16:00» بساعة الرياض. */
const starts = (input: AutoSlotRules, days?: number) =>
  plannedAutoSlots(input, NOW, days).map(({ startsAt }) => {
    const local = new Date(startsAt.getTime() + 3 * 3_600_000).toISOString();
    return `${local.slice(0, 10)} ${local.slice(11, 16)}`;
  });
const on = (date: string, input: AutoSlotRules) =>
  starts(input)
    .filter((text) => text.startsWith(date))
    .map((text) => text.slice(11));

describe("المواعيد من ساعات العمل", () => {
  it("تسعة مواعيد في اليوم، والماضي من اليوم لا يُنشأ، ولا موعد يوم الإجازة", () => {
    expect(on("2027-01-13", rules(MORNING))).toEqual([
      ...["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"],
    ]);
    // العاشرة الآن: موعد العاشرة بدأ
    expect(on("2027-01-12", rules(MORNING))[0]).toBe("11:00");
    expect(on("2027-01-15", rules(MORNING))).toEqual([]);
  });

  it("ثلاثون يومًا من اليوم، لا أكثر", () => {
    const all = starts(rules(MORNING));
    expect(all.at(-1)).toBe("2027-02-10 16:00");
    expect(new Set(all.map((text) => text.slice(0, 10))).size).toBe(26);
  });

  it("وردية الخميس العابرة منتصف الليل تنتهي الواحدة فجر الجمعة، ولا وردية تبدأ الجمعة", () => {
    expect(on("2027-01-14", rules(EVENING))).toEqual([
      ...["00:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"],
    ]);
    expect(on("2027-01-15", rules(EVENING))).toEqual(["00:00"]);
    expect(on("2027-01-16", rules(EVENING))[0]).toBe("16:00");
  });

  it("بعد منتصف الليل يبقى ذيل وردية الأمس الجارية", () => {
    const midnight = new Date("2027-01-12T20:30:00Z");
    const [first] = plannedAutoSlots(rules(EVENING), midnight);
    expect(first && clubMoment(first.startsAt)).toMatchObject({ date: "2027-01-13" });
    expect(first?.startsAt.toISOString()).toBe("2027-01-12T21:00:00.000Z");
  });

  it("ما لا يكتمل قبل نهاية الدوام لا يُنشأ", () => {
    expect(on("2027-01-13", rules(week(480, 600), [], { minutes: 50 }))).toEqual([
      "08:00",
      "08:50",
    ]);
  });

  it("غياب يوم كامل يسقط ورديته بذيلها، وغياب ساعات منه يسقطها وحدها، وحضور إضافي يضيف", () => {
    const off = [{ date: "2027-01-14", kind: "unavailable", window: null }] as const;
    expect(on("2027-01-14", rules(EVENING, off))).toEqual(["00:00"]);
    expect(on("2027-01-15", rules(EVENING, off))).toEqual([]);
    const lunch = { startMinute: 720, endMinute: 780 };
    const partial = [{ date: "2027-01-13", kind: "unavailable", window: lunch }] as const;
    expect(on("2027-01-13", rules(MORNING, partial))).toEqual([
      ...["08:00", "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"],
    ]);
    const friday = { startMinute: 840, endMinute: 960 };
    const extra = [{ date: "2027-01-15", kind: "available", window: friday }] as const;
    expect(on("2027-01-15", rules(MORNING, extra))).toEqual(["14:00", "15:00"]);
  });

  it("خارج ساعات الخدمة لا موعد، ويوم مغلق في النادي بلا مواعيد", () => {
    expect(on("2027-01-13", rules(week(360, 600)))).toEqual(["08:00", "09:00"]);
    const area = {
      satThu: { opens: "06:00", closes: "02:00" },
      fri: { opens: "13:00", closes: "00:00" },
    };
    const name = { ar: "إغلاق", en: "Closure" };
    const day = { name, from: "2027-01-13", to: "2027-01-13", closed: true, gym: area, pool: area };
    const venue = { ...VENUE, facilityHours: { ...PUBLISHED_HOURS, specials: [day] } };
    expect(on("2027-01-13", rules(MORNING, [], { venue }))).toEqual([]);
    expect(on("2027-01-14", rules(MORNING, [], { venue }))).toHaveLength(9);
  });

  it("مدرب موقوف بلا مواعيد", () => {
    expect(starts(rules(MORNING, [], { coachActive: false }))).toEqual([]);
  });
});

describe("الفرق بين المطلوب والقائم", () => {
  const at = (hour: number, minutes = 60) => {
    const startsAt = new Date(NOW.getTime() + hour * 3_600_000);
    return { startsAt, endsAt: new Date(startsAt.getTime() + minutes * 60_000) };
  };
  const standing = (id: string, hour: number, over: Partial<StandingSlot> = {}): StandingSlot => ({
    id,
    ...at(hour),
    capacity: 1,
    bookedCount: 0,
    auto: true,
    fullCapacity: null,
    ...over,
  });
  const diff = (rows: StandingSlot[], hours: number[], skips: number[] = []) =>
    diffAutoSlots({
      planned: hours.map((hour) => at(hour)),
      capacity: 1,
      standing: rows,
      skips: skips.map((hour) => at(hour)),
      isInside: (slot) =>
        hours.some((hour) => at(hour).startsAt.getTime() === slot.startsAt.getTime()),
    });

  const NONE = { create: [], remove: [], close: [], reopen: [] };

  it("المطابق لا يتغير، والخارج الخالي يُزال، والناقص يُنشأ", () => {
    expect(diff([standing("a", 1)], [1])).toEqual(NONE);
    expect(diff([standing("a", 1), standing("b", 2)], [1, 3])).toEqual({
      ...NONE,
      create: [at(3)],
      remove: ["b"],
    });
  });

  it("المحجوز واليدوي لا يُزالان، ولا يُنشأ فوقهما", () => {
    const rows = [
      standing("booked", 1.5, { bookedCount: 1 }),
      standing("manual", 5, { auto: false }),
    ];
    expect(diff(rows, [1, 2, 3, 5])).toEqual({ ...NONE, create: [at(3)], close: ["booked"] });
  });

  it("تغيّر عدد الأماكن يبدّل الخالي وحده", () => {
    const rows = [
      standing("a", 1, { capacity: 2 }),
      standing("b", 2, { capacity: 2, bookedCount: 1 }),
    ];
    expect(diff(rows, [1, 2])).toEqual({ ...NONE, create: [at(1)], remove: ["a"] });
  });

  it("محجوز خرج من الخطة يُغلق مرة، ويعود معها، واليدوي لا يُمس", () => {
    const shared = { capacity: 3, bookedCount: 1 };
    const closed = { capacity: 1, bookedCount: 1, fullCapacity: 3 };
    expect(diff([standing("a", 1, shared)], []).close).toEqual(["a"]);
    expect(diff([standing("a", 1, closed)], [])).toEqual(NONE);
    expect(diff([standing("a", 1, closed)], [1])).toEqual({ ...NONE, reopen: ["a"] });
    expect(diff([standing("a", 1, { ...shared, auto: false })], [])).toEqual(NONE);
    // أُلغي آخر حجوزاته وهو مغلق ثم عادت الساعات: يُبدَّل بموعد جديد بالإعداد الحالي
    expect(diff([standing("a", 1, { ...closed, bookedCount: 0 })], [1])).toEqual({
      ...NONE,
      create: [at(1)],
      remove: ["a"],
    });
  });

  it("ما ألغاه موظف لا يعود", () => {
    expect(diff([], [1, 2], [2]).create).toEqual([at(1)]);
  });
});

describe("المحجوز متعدد الأماكن حين تتغير الساعات", () => {
  const SEATS = 3;
  const hour = (text: string) => new Date(`2027-01-13T${text}:00+03:00`);
  const nine: StandingSlot = {
    id: "nine",
    startsAt: hour("09:00"),
    endsAt: hour("10:00"),
    capacity: SEATS,
    bookedCount: 1,
    auto: true,
    fullCapacity: null,
  };
  const closed: StandingSlot = { ...nine, capacity: 1, fullCapacity: SEATS };
  const sync = (input: AutoSlotRules, slot: StandingSlot) =>
    diffAutoSlots({
      planned: plannedAutoSlots(input, NOW),
      capacity: SEATS,
      standing: [slot],
      skips: [],
      isInside: (times) => isInsideHours(input, times, NOW),
    });
  const shared = (
    hours: readonly WeeklyWindow[],
    exceptions?: CoachAvailability["exceptions"],
    minutes = 60,
  ) => rules(hours, exceptions, { capacity: SEATS, minutes });
  const NO_WEDNESDAY = MORNING.filter(({ weekday }) => weekday !== 3);

  it("وردية تبدأ 08:30 بدل 08:00: موعد التاسعة يبقى مفتوحًا، ولا موعد يتقاطع معه", () => {
    const moved = shared(week(510, 1050));
    const { create, remove, close, reopen } = sync(moved, nine);
    expect({ remove, close, reopen }).toEqual({ remove: [], close: [], reopen: [] });
    const starts = create.map(({ startsAt }) => startsAt.getTime());
    expect(starts).not.toContain(hour("08:30").getTime());
    expect(starts).not.toContain(hour("09:30").getTime());
    expect(starts).toContain(hour("10:30").getTime());
    expect(sync(moved, closed).reopen).toEqual(["nine"]);
  });

  it("تغيّر المدة لا يغلقه، ولا يُنشأ فوقه", () => {
    const longer = shared(MORNING, [], 90);
    const { create, close } = sync(longer, nine);
    expect(close).toEqual([]);
    expect(create.some((slot) => slot.startsAt < nine.endsAt && slot.endsAt > nine.startsAt)).toBe(
      false,
    );
  });

  it.each([
    ["يوم إجازة", shared(NO_WEDNESDAY)],
    ["ساعات تبدأ بعده", shared(week(600, 1140))],
    ["ساعات تقطعه", shared(week(570, 1050))],
    ["غياب اليوم", shared(MORNING, [{ date: "2027-01-13", kind: "unavailable", window: null }])],
    [
      "غياب ساعته",
      shared(MORNING, [
        { date: "2027-01-13", kind: "unavailable", window: { startMinute: 540, endMinute: 600 } },
      ]),
    ],
    ["خارج ساعات الخدمة", { ...shared(MORNING), category: "swimming" as const }],
  ])("%s: يُغلق مرة، ويعود حين تعود الساعات", (_, outside) => {
    expect(sync(outside, nine).close).toEqual(["nine"]);
    expect(sync(outside, closed)).toMatchObject({ close: [], reopen: [], remove: [] });
    expect(sync(shared(MORNING), closed)).toMatchObject({ close: [], reopen: ["nine"] });
    expect(sync(shared(MORNING), nine)).toMatchObject({ close: [], reopen: [], remove: [] });
  });
});

describe("إعداد المواعيد التلقائية", () => {
  it("المدة من 5 إلى 480 دقيقة، والأماكن من 1 إلى 35", () => {
    const check = (minutes: number, capacity: number) =>
      checkAutoSlots({ enabled: true, minutes, capacity });
    expect(check(60, 1).ok).toBe(true);
    expect(check(4, 1)).toMatchObject({ error: { reason: "slot.minutes_invalid" } });
    expect(check(481, 1).ok).toBe(false);
    expect(check(60, 0)).toMatchObject({ error: { reason: "slot.capacity_invalid" } });
    expect(check(60, 36).ok).toBe(false);
  });
});
