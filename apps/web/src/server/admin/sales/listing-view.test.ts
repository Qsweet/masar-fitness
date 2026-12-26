import { money, type ListingPrice } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "@/i18n/admin";
import { adminOfferView, listedProducts } from "./listing-view";

const TEXT = getAdminDictionary().sales.plans.offer;
const NOW = new Date("2026-12-26T09:00:00Z");
const NAME = { ar: "عرض الشتاء", en: "Winter offer" };

function listing(endsAt: Date | null): ListingPrice {
  return {
    price: money(192_000),
    discount: { listPrice: money(240_000), promotionName: NAME, endsAt },
  };
}

describe("السعر بعد العرض التلقائي في اللوحة", () => {
  it("بلا خصم: لا عرض يُرسم", () => {
    expect(adminOfferView(undefined, TEXT, "Asia/Riyadh", NOW)).toBeUndefined();
    const plain: ListingPrice = { price: money(240_000), discount: null };
    expect(adminOfferView(plain, TEXT, "Asia/Riyadh", NOW)).toBeUndefined();
  });

  it("عرض بلا نهاية: الاسم والسعران، ولا متبقٍّ", () => {
    const view = adminOfferView(listing(null), TEXT, "Asia/Riyadh", NOW);
    expect(view?.listPrice).toEqual(money(240_000));
    expect(view?.price).toEqual(money(192_000));
    expect(view?.name).toBe("عرض تلقائي: عرض الشتاء");
    expect(view?.ends).toBe(TEXT.noEnd);
  });

  it("عرض له نهاية: التاريخ بتوقيت النادي والمتبقي بصيغ العدّ العربية", () => {
    const endsAt = new Date(NOW.getTime() + (2 * 24 + 5) * 3_600_000);
    const view = adminOfferView(listing(endsAt), TEXT, "Asia/Riyadh", NOW);
    expect(view?.ends).toContain("يتبقى يومان و5 ساعات");
    expect(view?.ends).toContain("28");
  });

  it("الإضافة والمنتج بلا نسخة سارية لا يُسعَّران وحدهما", () => {
    const version = { price: money(240_000), durationMonths: 3 };
    const rows = [
      { id: "a", kind: "membership", currentVersion: version },
      { id: "b", kind: "addon", currentVersion: version },
      { id: "c", kind: "membership", currentVersion: null },
    ] as unknown as Parameters<typeof listedProducts>[0];
    expect(listedProducts(rows)).toEqual([
      { productId: "a", kind: "membership", listPrice: money(240_000), paidMonths: 3 },
    ]);
  });
});
