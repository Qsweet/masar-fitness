import { countdownParts, money, type MembershipPlan, type PriceDiscount } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import {
  authoritativeNow,
  planOfferView,
  remainingText,
  timerUnits,
  type OfferTimerLabels,
} from "./plan-offer";
import { toPlanViews } from "./plan-view";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = new Date("2027-01-01T09:00:00Z");
/** 5 يناير 2027، 9:00 م بتوقيت الرياض. */
const ENDS = new Date("2027-01-05T18:00:00Z");

const DISCOUNT: PriceDiscount = {
  listPrice: money(280_000),
  promotionName: { ar: "عرض الشتاء", en: "Winter offer" },
  endsAt: ENDS,
};

function labels(locale: "ar" | "en"): OfferTimerLabels {
  const timer = planOfferView({ discount: DISCOUNT }, locale, NOW)?.timer;
  if (timer === undefined) {
    throw new Error("no timer");
  }
  return timer.labels;
}

function text(ms: number, locale: "ar" | "en" = "ar"): string {
  return remainingText(countdownParts(ms), labels(locale), locale);
}

describe("remainingText", () => {
  it("العربية: المفرد والمثنى بلا رقم، والجمع 3–10، والتمييز فوق العشرة", () => {
    expect(text(DAY + HOUR)).toBe("يوم واحد وساعة واحدة");
    expect(text(2 * DAY + 2 * HOUR)).toBe("يومان وساعتان");
    expect(text(3 * DAY + 5 * HOUR)).toBe("3 أيام و5 ساعات");
    expect(text(11 * DAY + 11 * HOUR)).toBe("11 يومًا و11 ساعة");
    expect(text(HOUR + MINUTE)).toBe("ساعة واحدة ودقيقة واحدة");
    expect(text(2 * HOUR + 2 * MINUTE)).toBe("ساعتان ودقيقتان");
    expect(text(3 * HOUR + 10 * MINUTE)).toBe("3 ساعات و10 دقائق");
    expect(text(5 * HOUR + 45 * MINUTE)).toBe("5 ساعات و45 دقيقة");
  });

  it("الحدود: 59 ثانية، 60 ثانية، ساعة، 24 ساعة، 48 ساعة، صفر، سالب", () => {
    expect(text(59 * SECOND)).toBe("أقل من دقيقة");
    expect(text(60 * SECOND)).toBe("دقيقة واحدة");
    expect(text(HOUR)).toBe("ساعة واحدة");
    expect(text(HOUR - 1)).toBe("59 دقيقة");
    expect(text(DAY)).toBe("يوم واحد");
    expect(text(DAY - 1)).toBe("23 ساعة و59 دقيقة");
    expect(text(2 * DAY)).toBe("يومان");
    expect(text(0)).toBe("أقل من دقيقة");
    expect(text(-5 * MINUTE)).toBe("أقل من دقيقة");
  });

  it("أكبر وحدتين فقط، بلا ثوانٍ: لا يتغير أكثر من مرة في الدقيقة", () => {
    expect(text(2 * DAY + 5 * HOUR + 30 * MINUTE + 12 * SECOND)).toBe("يومان و5 ساعات");
    expect(text(2 * DAY + 30 * MINUTE)).toBe("يومان و30 دقيقة");
    expect(text(5 * MINUTE + 59 * SECOND)).toBe(text(5 * MINUTE));
  });

  it("الإنجليزية", () => {
    expect(text(2 * DAY + 5 * HOUR, "en")).toBe("2 days and 5 hours");
    expect(text(HOUR + MINUTE, "en")).toBe("1 hour and 1 minute");
    expect(text(30 * SECOND, "en")).toBe("less than a minute");
  });
});

describe("timerUnits", () => {
  it("الثواني في الساعة الأخيرة وحدها، واليوم يسقط حين يصير صفرًا", () => {
    expect(timerUnits(countdownParts(2 * DAY))).toEqual(["days", "hours", "minutes"]);
    expect(timerUnits(countdownParts(DAY - 1))).toEqual(["hours", "minutes"]);
    expect(timerUnits(countdownParts(HOUR))).toEqual(["hours", "minutes"]);
    expect(timerUnits(countdownParts(HOUR - 1))).toEqual(["minutes", "seconds"]);
    expect(timerUnits(countdownParts(0))).toEqual(["minutes", "seconds"]);
  });
});

describe("planOfferView", () => {
  it("بلا خصم: لا شيء", () => {
    expect(planOfferView({}, "ar", NOW)).toBeUndefined();
  });

  it("السعر المشطوب ونصوصه، والعدّاد من النهاية الحقيقية ولحظة الرسم", () => {
    const view = planOfferView({ discount: DISCOUNT }, "ar", NOW);
    expect(view).toMatchObject({
      listPrice: { amount: "2,800", unit: "⃁", unitName: "ريال سعودي" },
      promotionName: "عرض الشتاء",
      labels: { was: "بدل", before: "السعر قبل الخصم", now: "السعر الآن" },
    });
    expect(view?.timer).toMatchObject({
      endsAtMs: ENDS.getTime(),
      renderedAtMs: NOW.getTime(),
      endsText: "ينتهي في 5 يناير 2027 في 9:00 م بتوقيت الرياض",
    });
  });

  it("الإنجليزية، وعرض بلا نهاية بلا عدّاد ولا تاريخ", () => {
    const view = planOfferView({ discount: DISCOUNT }, "en", NOW);
    expect(view?.labels).toEqual({ was: "Was", before: "Price before discount", now: "Price now" });
    expect(view?.timer?.endsText).toBe("Ends on 5 January 2027 at 21:00 Riyadh time");
    expect(planOfferView({ discount: { ...DISCOUNT, endsAt: null } }, "ar", NOW)?.timer).toBe(
      undefined,
    );
  });
});

function plan(overrides: Partial<MembershipPlan>): MembershipPlan {
  return {
    slug: "p",
    name: { ar: "باقة", en: "Plan" },
    tier: null,
    summary: { ar: "", en: "" },
    price: money(35_000),
    paidMonths: 1,
    bonusMonths: 0,
    benefits: [{ ar: "المسبح", en: "Pool" }],
    ...overrides,
  };
}

describe("toPlanViews مع عرض تلقائي", () => {
  const monthly = plan({ slug: "monthly", name: { ar: "شهري", en: "Monthly" } });
  /** سعر القائمة 2,800 والمحصَّل 2,240 (أرقام اختبار). */
  const annual = plan({
    slug: "annual",
    price: money(224_000),
    discount: DISCOUNT,
    paidMonths: 12,
    bonusMonths: 2,
  });
  const providers = { tabby: true, tamara: false };
  const [, view] = toPlanViews([monthly, annual], "ar", true, CONTACT_DEFAULT, providers, NOW);

  it("كل رقم مشتق من السعر المحصَّل لا من المشطوب", () => {
    expect(view?.price).toEqual({ amount: "2,240", unit: "⃁", unitName: "ريال سعودي" });
    expect(view?.offer?.listPrice).toEqual({ amount: "2,800", unit: "⃁", unitName: "ريال سعودي" });
    expect(view?.monthlyText).toBe("نحو 160 ⃁ شهريًا");
    expect(view?.savingsText).toBe("ما يعادل نحو 160\u00a0⃁ شهريًا بدل 350\u00a0⃁ في شهري");
    expect(view?.installmentText).toBe("أو 4 دفعات × 560 ⃁ عبر تابي");
    expect(view?.dailyText).toContain("5.2");
  });

  it("بلا عرض: `offer` غائب", () => {
    const [first] = toPlanViews([monthly, annual], "ar", true, CONTACT_DEFAULT);
    expect(first?.offer).toBeUndefined();
  });
});

describe("«الآن» بساعة الخادم لا بساعة الجهاز", () => {
  const RENDERED = Date.parse("2026-12-26T09:00:00Z");
  const SKEW = 45_000;

  it("ساعة الجهاز متأخرة 45 ثانية: الخادم هو المرجع، فلا يمتد العرض", () => {
    expect(authoritativeNow(RENDERED, RENDERED - SKEW, 0)).toBe(RENDERED);
    expect(authoritativeNow(RENDERED, RENDERED - SKEW + 10_000, 10_000)).toBe(RENDERED + 10_000);
  });

  it("ساعة الجهاز متقدمة 45 ثانية: تُعتمد، فينتهي العرض أبكر (الاتجاه الآمن)", () => {
    expect(authoritativeNow(RENDERED, RENDERED + SKEW, 0)).toBe(RENDERED + SKEW);
    expect(authoritativeNow(RENDERED, RENDERED + SKEW + 10_000, 10_000)).toBe(
      RENDERED + SKEW + 10_000,
    );
  });

  it("ساعة مطابقة، ومدة سالبة من ساعة رتيبة شاذة لا تُرجع الوقت", () => {
    expect(authoritativeNow(RENDERED, RENDERED + 3_000, 3_000)).toBe(RENDERED + 3_000);
    expect(authoritativeNow(RENDERED, RENDERED - SKEW, -5_000)).toBe(RENDERED);
  });
});
