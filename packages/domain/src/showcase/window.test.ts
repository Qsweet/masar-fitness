import { describe, expect, it } from "vitest";
import { money } from "../money";
import { isWithinWindow, showcasePrice, showcaseState, showcaseWindow } from "./window";

const START = new Date("2026-12-01T00:00:00Z");
const END = new Date("2026-12-10T00:00:00Z");
const own = { promotionId: null, startsAt: START, endsAt: END };

describe("نافذة عرض الواجهة", () => {
  it("المربوط بعرض تسعير يأخذ نافذته منه وحده", () => {
    const linked = { promotionId: "p", startsAt: null, endsAt: null };
    const promotion = { startsAt: START, endsAt: END };
    expect(showcaseWindow(linked, promotion)).toEqual(promotion);
    expect(showcaseWindow(linked, null)).toBeNull();
  });

  it("غير المربوط بنافذته، وبلا بداية لا نافذة", () => {
    expect(showcaseWindow(own, null)).toEqual({ startsAt: START, endsAt: END });
    expect(showcaseWindow({ ...own, startsAt: null }, null)).toBeNull();
  });

  it("البداية شاملة والنهاية غير شاملة: عند النهاية تمامًا خارجها", () => {
    const window = { startsAt: START, endsAt: END };
    expect(isWithinWindow(window, START)).toBe(true);
    expect(isWithinWindow(window, new Date(END.getTime() - 1))).toBe(true);
    expect(isWithinWindow(window, END)).toBe(false);
    expect(isWithinWindow({ startsAt: START, endsAt: null }, new Date("2099-01-01"))).toBe(true);
  });
});

describe("حالة عرض الواجهة", () => {
  const window = { startsAt: START, endsAt: END };
  const facts = { visible: true, window, applies: true };

  it("بالترتيب: مخفي، ثم مجدول، ثم منتهٍ، ثم لا يُطبَّق، ثم ظاهر", () => {
    expect(showcaseState({ ...facts, visible: false }, START)).toBe("hidden");
    expect(showcaseState(facts, new Date(START.getTime() - 1))).toBe("scheduled");
    expect(showcaseState(facts, END)).toBe("ended");
    expect(showcaseState({ ...facts, applies: false }, START)).toBe("not_applied");
    expect(showcaseState({ ...facts, window: null }, START)).toBe("not_applied");
    expect(showcaseState(facts, START)).toBe("live");
  });
});

describe("كتلة السعر", () => {
  it("للشخص بالهللة بالنصف يُرفع، وبلا عدد أشخاص لا شيء", () => {
    const price = showcasePrice(money(500_000), money(399_900), 3);
    expect(price.perPerson?.amountMinor).toBe(133_300);
    expect(showcasePrice(money(100), money(100), null).perPerson).toBeNull();
    expect(showcasePrice(money(100), money(101), 2).perPerson?.amountMinor).toBe(51);
  });
});
