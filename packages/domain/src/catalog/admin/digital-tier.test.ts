import { describe, expect, it } from "vitest";
import {
  DIGITAL_ACCESS_DAYS,
  hasProductStatusActions,
  parseDigitalAccessDays,
  parseDigitalTierPrice,
  validateDigitalTier,
} from "./digital-tier";

const INPUT = {
  slug: "yalla-week",
  nameAr: "أسبوع",
  nameEn: "One week",
  summaryAr: "",
  summaryEn: "",
  sortOrder: "2",
  price: "199",
  accessDays: "7",
};

describe("مدد يلا ستارت", () => {
  it("القائمة المغلقة: أسبوع، شهر، 3 و6 أشهر، سنة", () => {
    expect(DIGITAL_ACCESS_DAYS).toEqual([7, 30, 90, 180, 365]);
  });

  it.each(["7", "30", "90", "180", "365", " 30 "])("«%s» مقبولة", (text) => {
    expect(parseDigitalAccessDays(text)).toMatchObject({ ok: true, value: Number(text) });
  });

  it.each(["", "0", "14", "28", "366", "7.5", "-7", "seven", "0007"])("«%s» مرفوضة", (text) => {
    expect(parseDigitalAccessDays(text)).toMatchObject({
      ok: false,
      error: { reason: "catalog.access_days_invalid" },
    });
  });

  it("مدة قائمة خارج القائمة تبقى مقبولة ما دامت لم تتغير", () => {
    expect(parseDigitalAccessDays("42", 42)).toMatchObject({ ok: true, value: 42 });
    expect(parseDigitalAccessDays("43", 42).ok).toBe(false);
  });

  it("مدة جديدة: الهوية والسعر بالهللة والأيام", () => {
    expect(validateDigitalTier(INPUT)).toEqual({
      ok: true,
      value: {
        slug: "yalla-week",
        identity: {
          name: { ar: "أسبوع", en: "One week" },
          summary: { ar: "", en: "" },
          tier: null,
          sortOrder: 2,
        },
        priceMinor: 19_900,
        accessDays: 7,
      },
    });
  });

  it("كل خطأ بحقله، ومعًا", () => {
    const checked = validateDigitalTier({
      ...INPUT,
      slug: "Bad Slug",
      price: "0",
      accessDays: "8",
    });
    const fields = checked.ok ? [] : checked.error.map((issue) => issue.field);
    expect(fields).toEqual(["slug", "price", "accessDays"]);
  });

  it.each([
    ["1,299", 129_900],
    ["499.5", 49_950],
  ])("السعر «%s»", (text, minor) => {
    expect(parseDigitalTierPrice(text)).toMatchObject({ ok: true, value: minor });
  });

  it.each(["0", "-1", "", "abc", "1.999"])("السعر «%s» مرفوض", (text) => {
    expect(parseDigitalTierPrice(text).ok).toBe(false);
  });

  it("النشر والإخفاء: الاشتراك والإضافة والبرنامج الرقمي، لا الخدمة بتقييم", () => {
    expect(
      (["membership", "addon", "digital_program", "assessed_service"] as const).map(
        hasProductStatusActions,
      ),
    ).toEqual([true, true, true, false]);
  });
});
