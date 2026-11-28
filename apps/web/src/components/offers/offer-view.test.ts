import type { LiveShowcaseOffer, ShowcaseOfferRecord } from "@masar/db";
import { money, type ShowcaseOfferContent } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { toShowcaseViews, type OfferViewContext } from "./offer-view";

const NOW = new Date("2026-12-01T09:00:00Z"); // 12:00 بتوقيت الرياض
const HOUR = 3_600_000;

function content(change: Partial<ShowcaseOfferContent> = {}): ShowcaseOfferContent {
  return {
    title: { ar: "عرض الشتاء", en: "Winter offer" },
    description: { ar: "وصف", en: "Description" },
    badge: { ar: "حصري", en: "Exclusive" },
    imageId: null,
    cta: "buy",
    whatsappMessage: { ar: "", en: "" },
    productId: "product",
    promotionId: "promotion",
    showPrice: true,
    groupSize: null,
    startsAt: null,
    endsAt: null,
    sortOrder: 0,
    visible: true,
    ...change,
  };
}

function entry(
  change: Partial<ShowcaseOfferContent> = {},
  endsAt: Date | null = new Date(NOW.getTime() + 50 * HOUR),
  quote: LiveShowcaseOffer["quote"] = { list: money(500_000), total: money(399_900) },
): LiveShowcaseOffer {
  const record: ShowcaseOfferRecord = {
    id: "offer-1",
    content: content(change),
    window: { startsAt: new Date("2026-11-01T00:00:00Z"), endsAt },
    product: { id: "product", slug: "annual", name: { ar: "سنوي", en: "Annual" } },
    promotion: null,
    image: null,
    lockToken: "1",
    createdAt: NOW,
  };
  return { record, quote };
}

function context(change: Partial<OfferViewContext> = {}): OfferViewContext {
  return {
    locale: "ar",
    dictionary: defaultDictionary("ar"),
    contact: CONTACT_DEFAULT,
    checkoutEnabled: true,
    now: NOW,
    ...change,
  };
}

describe("عرض الواجهة للرسم", () => {
  it("السعر من عرض السعر: الإجمالي، والأصلي حين يخفضه العرض، وللشخص بعدد الأشخاص", () => {
    const [view] = toShowcaseViews([entry({ groupSize: 3 })], context());
    expect(view?.price?.total).toEqual({ amount: "3,999", unit: "ر.س" });
    expect(view?.price?.was).toEqual({ amount: "5,000", unit: "ر.س" });
    expect(view?.price?.perPerson).toBe("1,333 ر.س للشخص عند اشتراك 3 أشخاص");
  });

  it("بلا خفض لا سعر مشطوب، وبلا «اعرض السعر» لا كتلة سعر", () => {
    const same = { list: money(100_000), total: money(100_000) };
    expect(toShowcaseViews([entry({}, null, same)], context())[0]?.price?.was).toBeUndefined();
    expect(toShowcaseViews([entry({ showPrice: false })], context())[0]?.price).toBeNull();
  });

  it("العدّاد من النهاية الحقيقية ولحظة الطلب، ونص النهاية بتوقيت الرياض", () => {
    const [view] = toShowcaseViews(
      [entry()],
      context({ locale: "en", dictionary: defaultDictionary("en") }),
    );
    expect(view?.countdown?.initial).toEqual({ days: 2, hours: 2, minutes: 0, seconds: 0 });
    expect(view?.countdown?.urgency).toBe("none");
    expect(view?.countdown?.renderedAtMs).toBe(NOW.getTime());
    expect(view?.countdown?.endsText).toBe("Ends on 3 December 2026 at 14:00");
  });

  it("آخر 24 ساعة إلحاح، وبلا نهاية لا عدّاد", () => {
    const soon = entry({}, new Date(NOW.getTime() + 5 * HOUR));
    expect(toShowcaseViews([soon], context())[0]?.countdown?.urgency).toBe("today");
    expect(toShowcaseViews([entry({}, null)], context())[0]?.countdown).toBeNull();
  });

  it("الشراء إلى السلة والشراء مفتوح، وإلا واتساب برسالة تسمّي العرض", () => {
    expect(toShowcaseViews([entry()], context())[0]?.action.purchase).toEqual({
      kind: "cart",
      slug: "annual",
      locale: "ar",
    });
    const closed = toShowcaseViews([entry()], context({ checkoutEnabled: false }))[0]?.action;
    expect(
      closed?.purchase.kind === "whatsapp" && decodeURIComponent(closed.purchase.href),
    ).toContain("«عرض الشتاء»");
  });

  it("زر واتساب برسالة العرض نفسها", () => {
    const whatsapp = entry({
      cta: "whatsapp",
      whatsappMessage: { ar: "نحن ثلاثة أصدقاء", en: "We are three" },
    });
    const action = toShowcaseViews([whatsapp], context())[0]?.action;
    expect(action?.label).toBe(defaultDictionary("ar").offers.whatsapp);
    expect(
      action?.purchase.kind === "whatsapp" && decodeURIComponent(action.purchase.href),
    ).toContain("نحن ثلاثة أصدقاء");
  });
});
