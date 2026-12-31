import { describe, expect, it } from "vitest";
import {
  currentMembership,
  membershipStanding,
  type MembershipRecord,
} from "./membership-standing";
import { formatPlainDate, plainDate, plainDateInZone } from "./plain-date";

const RIYADH = "Asia/Riyadh";
const END = plainDate(2027, 3, 1);

function record(id: string, overrides: Partial<MembershipRecord> = {}): MembershipRecord {
  return {
    id,
    status: "scheduled",
    startRule: "on_payment",
    orderPaidAt: new Date("2027-02-10T09:00:00Z"),
    paidOn: plainDate(2027, 2, 10),
    paidMonths: 3,
    bonusMonths: 1,
    paidDays: 0,
    startsOn: null,
    endsOn: null,
    closedOn: null,
    replacedById: null,
    orderRefunded: false,
    reversalOpen: false,
    balanceDue: false,
    ...overrides,
  };
}

const CURRENT = record("a", {
  status: "active",
  orderPaidAt: new Date("2026-12-01T09:00:00Z"),
  startsOn: plainDate(2026, 12, 1),
  endsOn: END,
});
const RENEWAL = record("b");

describe("membershipStanding: التجديد عند حدّ اليوم بتوقيت الرياض", () => {
  it.each([
    ["قبل النهاية بيوم", "2027-02-27T12:00:00Z", "active", "scheduled"],
    ["آخر جزء من آخر يوم (23:59:59.999)", "2027-02-28T20:59:59.999Z", "active", "scheduled"],
    ["منتصف ليل الرياض تمامًا", "2027-02-28T21:00:00Z", "expired", "active"],
    ["منتصف ليل UTC بعده بثلاث ساعات", "2027-03-01T00:00:00Z", "expired", "active"],
    ["بعد شهور بلا عامل", "2027-08-15T09:00:00Z", "expired", "active"],
  ])("%s", (_label, instant, current, renewal) => {
    const today = plainDateInZone(new Date(instant), RIYADH);
    const all = [CURRENT, RENEWAL];
    expect(membershipStanding(CURRENT, all, today).status).toBe(current);
    const standing = membershipStanding(RENEWAL, all, today);
    expect(standing.status).toBe(renewal);
    expect(standing.activationDue).toBe(renewal === "active");
  });

  it("المدة تبدأ يوم التفعيل كاملة: في موعده من نهاية السابق، والمتأخر لا يخسر يومًا", () => {
    const period = (today: typeof END) => {
      const { startsOn, endsOn } = membershipStanding(RENEWAL, [CURRENT, RENEWAL], today);
      return [startsOn, endsOn].map((date) => (date === null ? null : formatPlainDate(date)));
    };
    expect(period(END)).toEqual(["2027-03-01", "2027-07-01"]);
    expect(period(plainDate(2027, 3, 31))).toEqual(["2027-03-31", "2027-07-31"]);
    expect(period(plainDate(2027, 2, 28))).toEqual([null, null]);
  });
});

describe("membershipStanding: ما يؤخر التجديد", () => {
  it.each([
    ["لا اشتراك آخر", [], "active"],
    ["السابق مجمَّد ولو مضت نهايته المكتوبة", [{ ...CURRENT, status: "frozen" }], "scheduled"],
    ["السابق ملغى", [{ ...CURRENT, status: "cancelled" }], "active"],
    ["السابق مكتوب منتهيًا", [{ ...CURRENT, status: "expired" }], "active"],
    [
      "نشط آخر بدأ بعد دفع التجديد",
      [
        {
          ...CURRENT,
          orderPaidAt: new Date("2027-02-20T09:00:00Z"),
          endsOn: plainDate(2027, 9, 1),
        },
      ],
      "scheduled",
    ],
    [
      "مجدول أسبق ينتظر أول زيارة: مدته لم تبدأ فلا يؤخر",
      [record("z", { startRule: "on_first_visit", orderPaidAt: new Date("2027-01-01T09:00:00Z") })],
      "active",
    ],
  ] as const)("%s", (_label, others, expected) => {
    expect(membershipStanding(RENEWAL, [RENEWAL, ...others], END).status).toBe(expected);
  });

  it("تجديدان متتابعان: الأسبق دفعًا وحده يسري، والمعرّف يحسم التساوي", () => {
    const later = record("0", { orderPaidAt: new Date("2027-02-11T09:00:00Z") });
    const twin = record("c");
    const all = [later, twin, CURRENT, RENEWAL];
    const statuses = all.map((item) => membershipStanding(item, all, END).status);
    expect(statuses).toEqual(["scheduled", "scheduled", "expired", "active"]);
  });

  it("on_first_visit لا يبدأ بالساعة أبدًا", () => {
    const visit = record("v", { startRule: "on_first_visit" });
    expect(membershipStanding(visit, [CURRENT, visit], plainDate(2030, 1, 1))).toEqual({
      status: "scheduled",
      startsOn: null,
      endsOn: null,
      activationDue: false,
      hold: "first_visit",
    });
  });
});

describe("membershipStanding: مال مسترد أو معكوس، وما يحتاج موظفًا", () => {
  const refunded = { ...RENEWAL, orderRefunded: true };
  const reversed = { ...RENEWAL, reversalOpen: true };

  it("المسترد كاملًا لا حق له ولا دور، ساريًا كان أو مجدولًا، ولا يؤخر من بعده", () => {
    const next = record("n", { orderPaidAt: new Date("2027-02-20T09:00:00Z") });
    const active = { ...CURRENT, orderRefunded: true };
    const all = [refunded, active, next];
    const today = plainDate(2027, 2, 20);
    expect(membershipStanding(refunded, all, today)).toMatchObject({
      status: "cancelled",
      activationDue: false,
      hold: "refunded",
    });
    expect(membershipStanding(active, all, today).status).toBe("cancelled");
    expect(membershipStanding(next, all, today)).toMatchObject({ status: "active", hold: null });
    expect(currentMembership([refunded, active], today)).toBeUndefined();
  });

  it("حادثة عكس مفتوحة: يُقرأ ساريًا ومحجوزًا عن الكتابة، وبحلها يصير مستحقًا", () => {
    const at = (item: MembershipRecord) => membershipStanding(item, [CURRENT, item], END);
    expect(at(reversed)).toMatchObject({ status: "active", activationDue: true, hold: "reversal" });
    expect(at(RENEWAL)).toMatchObject({ status: "active", activationDue: true, hold: null });
  });

  it("سبب الانتظار: دوره، أو سابق مجمَّد، أو مال معكوس عليه أو على سابقه", () => {
    const today = plainDate(2027, 2, 20);
    const hold = (previous: MembershipRecord, own = RENEWAL) =>
      membershipStanding(own, [previous, own], today).hold;
    expect(hold(CURRENT)).toBe("queue");
    expect(hold({ ...CURRENT, status: "frozen" })).toBe("frozen");
    expect(hold({ ...CURRENT, reversalOpen: true })).toBe("reversal");
    expect(hold(CURRENT, reversed)).toBe("reversal");
  });

  it("المُغلق بتجديد: نهايته يوم إغلاقه لا ends_on الأصلي", () => {
    const closed = replaced(CURRENT, "b", plainDate(2027, 2, 19));
    const renewal = { ...RENEWAL, status: "active" as const, endsOn: plainDate(2027, 7, 1) };
    expect(membershipStanding(closed, [closed, renewal], plainDate(2027, 2, 20))).toMatchObject({
      status: "expired",
      endsOn: plainDate(2027, 2, 19),
    });
  });
});

function replaced(
  item: MembershipRecord,
  replacedById: string,
  closedOn: MembershipRecord["closedOn"],
): MembershipRecord {
  return { ...item, status: "expired", replacedById, closedOn };
}

describe("membershipStanding: استرداد تجديد حل محل غيره", () => {
  const day = (month: number, date: number) => plainDate(2027, month, date);
  const active = (id: string, startsOn: typeof END, endsOn: typeof END, orderRefunded = false) =>
    record(id, { status: "active", startsOn, endsOn, orderRefunded });
  const A = replaced(active("a", day(1, 1), day(6, 1)), "b", day(2, 1));
  const at = (all: readonly MembershipRecord[], today: typeof END) =>
    all.map((item) => membershipStanding(item, all, today).status);

  it("السابق يعود ساريًا حتى نهايته الأصلية، ولا يومًا بعدها", () => {
    const all = [A, active("b", day(2, 1), day(8, 1), true)];
    expect(at(all, day(2, 10))).toEqual(["active", "cancelled"]);
    expect(membershipStanding(A, all, day(2, 10)).endsOn).toEqual(day(6, 1));
    expect(at(all, day(5, 31))).toEqual(["active", "cancelled"]);
    expect(at(all, day(6, 1))).toEqual(["expired", "cancelled"]);
  });

  it("سلسلة أ ← ب ← ج: أيام أ محفوظة في ج ما دام ج غير مسترد، ولا تُحسب مرتين", () => {
    const chain = (bRefunded: boolean, cRefunded: boolean) => [
      A,
      replaced(active("b", day(2, 1), day(8, 1), bRefunded), "c", day(3, 1)),
      active("c", day(3, 1), day(9, 1), cRefunded),
    ];
    expect(at(chain(true, false), day(3, 10))).toEqual(["expired", "expired", "active"]);
    expect(at(chain(false, true), day(3, 10))).toEqual(["expired", "active", "cancelled"]);
    expect(at(chain(true, true), day(3, 10))).toEqual(["active", "cancelled", "cancelled"]);
  });

  it("السابق مسترد هو أيضًا: لا يعود", () => {
    const all = [{ ...A, orderRefunded: true }, active("b", day(2, 1), day(8, 1), true)];
    expect(at(all, day(2, 10))).toEqual(["cancelled", "cancelled"]);
  });

  it("السابق العائد يؤخر مجدولًا قديمًا كأي ساري", () => {
    const all = [A, active("b", day(2, 1), day(8, 1), true), record("s")];
    expect(at(all, day(3, 1)).at(-1)).toBe("scheduled");
    expect(at(all, day(6, 1)).at(-1)).toBe("active");
  });
});

describe("membershipStanding: مقسَّط فُقد بالتعثر (القرار 220)", () => {
  it("أيام من قبله دُفعت وحدها فتعود إليه حتى نهايتها، والمفقود ملغى", () => {
    const paid = {
      ...CURRENT,
      status: "expired" as const,
      closedOn: plainDate(2027, 2, 10),
      replacedById: "b",
    };
    const lost = record("b", { status: "cancelled" });
    const today = plainDate(2027, 2, 20);
    expect(membershipStanding(paid, [paid, lost], today)).toMatchObject({
      status: "active",
      endsOn: END,
    });
    expect(membershipStanding(lost, [paid, lost], today).status).toBe("cancelled");
    const kept = record("b", { status: "active", startsOn: plainDate(2027, 2, 10), endsOn: END });
    expect(membershipStanding(paid, [paid, kept], today).status).toBe("expired");
  });
});

describe("membershipStanding: عالق عُكس ماله له نهاية", () => {
  const stuck = record("b", { reversalOpen: true });

  it("مدته من نهاية السابق، ولا تتحرك مع اليوم، وتنتهي", () => {
    const at = (today: typeof END) => membershipStanding(stuck, [CURRENT, stuck], today);
    const period = { startsOn: END, endsOn: plainDate(2027, 7, 1), hold: "reversal" };
    expect(at(END)).toMatchObject({ status: "active", ...period });
    expect(at(plainDate(2027, 6, 30))).toMatchObject({ status: "active", ...period });
    expect(at(plainDate(2027, 7, 1))).toMatchObject({ status: "expired", ...period });
    expect(at(plainDate(2030, 3, 1))).toMatchObject({ status: "expired", ...period });
  });

  it("بلا سابق، أو سابق انتهى قبل الدفع: من يوم الدفع", () => {
    const old = { ...CURRENT, endsOn: plainDate(2027, 1, 1) };
    for (const all of [[stuck], [old, stuck]]) {
      const standing = membershipStanding(stuck, all, plainDate(2027, 5, 1));
      expect(standing).toMatchObject({ status: "active", startsOn: plainDate(2027, 2, 10) });
    }
  });

  it("شراء لاحق لا يمدّ نهايته، وبعد نهايته لا يحجز من بعده", () => {
    const later = { orderPaidAt: new Date("2027-03-20T09:00:00Z"), paidOn: plainDate(2027, 3, 20) };
    const dates = { startsOn: plainDate(2027, 3, 20), endsOn: plainDate(2027, 9, 20) };
    const bought = record("c", { ...later, ...dates, status: "active" });
    const waiting = record("d", later);
    const today = plainDate(2027, 10, 1);
    const extended = membershipStanding(stuck, [CURRENT, stuck, bought], today);
    expect(extended).toMatchObject({ status: "expired", endsOn: plainDate(2027, 7, 1) });
    expect(membershipStanding(waiting, [stuck, waiting], today).status).toBe("active");
  });
});

describe("membershipStanding: مجدول بتواريخ مكتوبة", () => {
  const dated = record("d", { startsOn: END, endsOn: plainDate(2027, 7, 1) });

  it.each([
    [plainDate(2027, 2, 28), "scheduled", false],
    [END, "active", true],
    [plainDate(2027, 6, 30), "active", true],
    [plainDate(2027, 7, 1), "expired", true],
  ] as const)("%o ⇒ %s", (today, status, activationDue) => {
    const { startsOn, endsOn } = dated;
    expect(membershipStanding(dated, [dated], today)).toEqual({
      status,
      startsOn,
      endsOn,
      activationDue,
      hold: status === "scheduled" ? "queue" : null,
    });
  });

  it("يؤخر غيره ما دام ساريًا، ولا يؤخره بعد نهايته", () => {
    const waiting = record("e", { orderPaidAt: new Date("2027-02-01T09:00:00Z") });
    const at = (today: typeof END) => membershipStanding(waiting, [dated, waiting], today).status;
    expect(at(plainDate(2027, 6, 30))).toBe("scheduled");
    expect(at(plainDate(2027, 7, 1))).toBe("active");
  });
});

describe("currentMembership", () => {
  it("الساري لا يحجبه تجديد أحدث، ثم التجديد يحل محله يوم النهاية", () => {
    const all = [RENEWAL, CURRENT];
    expect(currentMembership(all, plainDate(2027, 2, 28))?.record.id).toBe("a");
    expect(currentMembership(all, END)).toMatchObject({
      record: { id: "b" },
      standing: { status: "active", activationDue: true },
    });
  });

  it("المجمَّد قبل المجدول، ولا شيء حين لا يبقى حي", () => {
    const frozen: MembershipRecord = { ...CURRENT, status: "frozen" };
    expect(currentMembership([RENEWAL, frozen], END)?.record.id).toBe("a");
    expect(currentMembership([CURRENT], END)).toBeUndefined();
    expect(currentMembership([], END)).toBeUndefined();
  });

  it("ساريان متراكبان في بيانات قديمة: الأبعد نهاية، أيًّا كان الأسبق دفعًا", () => {
    const longer = { ...CURRENT, id: "z", endsOn: plainDate(2027, 12, 1) };
    longer.orderPaidAt = new Date("2027-01-01T09:00:00Z");
    expect(currentMembership([CURRENT, longer], plainDate(2027, 2, 1))?.record.id).toBe("z");
  });
});
