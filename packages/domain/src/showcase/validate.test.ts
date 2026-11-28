import { describe, expect, it } from "vitest";
import {
  validateShowcaseOffer,
  type ShowcaseOfferInput,
  type ShowcaseReferences,
} from "./validate";

const PRODUCT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const refs: ShowcaseReferences = {
  products: new Set([PRODUCT, OTHER]),
  promotions: new Map([
    [
      "auto",
      {
        automatic: true,
        archived: false,
        scope: { kind: "listed_products", productIds: [PRODUCT] },
      },
    ],
    ["coupon", { automatic: false, archived: false, scope: { kind: "all_products" } }],
    ["old", { automatic: true, archived: true, scope: { kind: "all_products" } }],
  ]),
  images: new Set(["img"]),
  timeZone: "Asia/Riyadh",
};
const both = (ar: string, en: string) => ({ ar, en });
const BASE: ShowcaseOfferInput = {
  title: both("عرض الأصدقاء", "Friends offer"),
  description: both("", ""),
  badge: both("", ""),
  whatsappMessage: both("مرحبًا", "Hello"),
  imageId: "",
  cta: "whatsapp",
  productId: "",
  promotionId: "",
  showPrice: false,
  groupSize: "",
  startsAt: "2026-12-01T00:00",
  endsAt: "",
  sortOrder: "0",
  visible: false,
};

function fields(input: Partial<ShowcaseOfferInput>): string[] {
  const result = validateShowcaseOffer({ ...BASE, ...input }, refs);
  return result.ok ? [] : result.error.map((issue) => `${issue.field}:${issue.reason}`);
}

describe("التحقق من عرض الواجهة", () => {
  it("عرض واتساب بلا سعر ولا نهاية صالح، والبداية بتوقيت الرياض", () => {
    const result = validateShowcaseOffer(BASE, refs);
    expect(result.ok && result.value.startsAt?.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(result.ok && result.value.endsAt).toBeNull();
  });

  it("العنوان باللغتين ورسالة واتساب باللغتين لزر واتساب", () => {
    expect(fields({ title: both("", ""), whatsappMessage: both("", "Hi") })).toEqual([
      "title.ar:showcase.title_required",
      "title.en:showcase.title_required",
      "whatsappMessage.ar:showcase.message_required",
    ]);
  });

  it("زر الشراء يحتاج باقة، ورسالة واتساب لا تُحفظ معه", () => {
    expect(fields({ cta: "buy" })).toEqual(["productId:showcase.product_required"]);
    const result = validateShowcaseOffer({ ...BASE, cta: "buy", productId: PRODUCT }, refs);
    expect(result.ok && result.value.whatsappMessage).toEqual(both("", ""));
  });

  it("المربوط بعرض تسعير: تلقائي غير مؤرشف يشمل الباقة، ونافذته منه", () => {
    expect(fields({ promotionId: "coupon", productId: PRODUCT })).toEqual([
      "promotionId:showcase.promotion_coupon",
    ]);
    expect(fields({ promotionId: "old", productId: PRODUCT })).toEqual([
      "promotionId:showcase.promotion_unknown",
    ]);
    expect(fields({ promotionId: "auto" })).toEqual([
      "promotionId:showcase.promotion_needs_product",
    ]);
    expect(fields({ promotionId: "auto", productId: OTHER })).toEqual([
      "promotionId:showcase.promotion_scope",
    ]);
    const linked = validateShowcaseOffer(
      { ...BASE, promotionId: "auto", productId: PRODUCT, startsAt: "bad" },
      refs,
    );
    expect(linked.ok && [linked.value.startsAt, linked.value.endsAt]).toEqual([null, null]);
  });

  it("السعر يحتاج باقة، وعدد الأشخاص يحتاج السعر وبين 2 و20", () => {
    expect(fields({ showPrice: true })).toEqual(["showPrice:showcase.price_needs_product"]);
    expect(fields({ groupSize: "3" })).toEqual(["groupSize:showcase.group_needs_price"]);
    expect(fields({ groupSize: "1", showPrice: true, productId: PRODUCT })).toEqual([
      "groupSize:showcase.group_invalid",
    ]);
    const ok = validateShowcaseOffer(
      { ...BASE, groupSize: "٣", showPrice: true, productId: PRODUCT },
      refs,
    );
    expect(ok.ok && ok.value.groupSize).toBe(3);
  });

  it("بلا عرض تسعير: البداية إلزامية والنهاية بعدها", () => {
    expect(fields({ startsAt: "" })).toEqual(["startsAt:showcase.starts_required"]);
    expect(fields({ endsAt: "2026-11-30T23:00" })).toEqual(["endsAt:slider.schedule_order"]);
  });

  it("المراجع من نادي الموظف وحده، والترتيب والزر بقيمهما", () => {
    expect(fields({ productId: "x", imageId: "nope", sortOrder: "1000", cta: "call" })).toEqual([
      "productId:showcase.product_unknown",
      "imageId:showcase.image_unknown",
      "cta:showcase.cta_unknown",
      "sortOrder:showcase.sort_invalid",
    ]);
  });

  it("النص بقواعد المحتوى: سطر واحد وحد الطول", () => {
    expect(fields({ badge: both("أ".repeat(25), "") })).toEqual(["badge.ar:slider.too_long"]);
  });
});
