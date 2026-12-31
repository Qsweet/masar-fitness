import { describe, expect, it } from "vitest";
import {
  decodeIntent,
  encodeIntent,
  intentSignature,
  planScope,
  type IntentScope,
} from "./intent-codec";

const KEY = "0b6c1a52-8f0e-4c55-9a43-2f8f8d7c1e11";
const SCOPE: IntentScope = {
  slug: "three-months",
  addonSlugs: ["b-addon", "a-addon"],
  coupon: "DEMO10",
  totalMinor: 64_900,
  locale: "ar",
  contractVersion: null,
  payPlan: null,
};

describe("كوكي نية الشراء", () => {
  it("يُقرأ كما كُتب: المفتاح وبصمة ما طُلب، بلا سعر ظاهر ولا بيانات شخصية", () => {
    const raw = encodeIntent(KEY, SCOPE);
    expect(raw).toMatch(/^v1\.[0-9a-f-]{36}\.[0-9a-f]{32}$/u);
    expect(decodeIntent(raw)).toEqual({ idempotencyKey: KEY, signature: intentSignature(SCOPE) });
    expect(raw).not.toContain("64900");
    expect(raw).not.toContain("DEMO10");
  });

  it("ترتيب الإضافات لا يغيّر البصمة", () => {
    const reordered = { ...SCOPE, addonSlugs: ["a-addon", "b-addon"] };
    expect(intentSignature(reordered)).toBe(intentSignature(SCOPE));
  });

  it("أي تغيير في المطلوب (باقة، إضافة، كوبون، إجمالي، لغة) بصمة أخرى ⇒ نية جديدة", () => {
    const changes: Partial<IntentScope>[] = [
      { slug: "six-months" },
      { addonSlugs: ["a-addon"] },
      { coupon: "" },
      { totalMinor: 64_901 },
      { locale: "en" },
    ];
    for (const change of changes) {
      expect(intentSignature({ ...SCOPE, ...change }), JSON.stringify(change)).not.toBe(
        intentSignature(SCOPE),
      );
    }
  });

  it("كوكي غائب أو تالف أو بصيغة أخرى ⇒ null بلا خطأ", () => {
    const valid = encodeIntent(KEY, SCOPE);
    const broken = [
      undefined,
      "",
      "v2.x",
      valid.replace("v1.", "v9."),
      `${valid}x`,
      valid.slice(0, -1),
      `v1.not-a-uuid.${"a".repeat(32)}`,
      `v1.${KEY}.${"Z".repeat(32)}`,
    ];
    for (const raw of broken) {
      expect(decodeIntent(raw), String(raw)).toBeNull();
    }
  });

  it("التقسيط: جدول آخر أو نسخة شروط أخرى نية جديدة، لا عودة إلى الطلب السابق", () => {
    const signed = (offer: string, terms: string) =>
      intentSignature({ ...SCOPE, payPlan: planScope("weekly", offer, terms) });
    expect(signed("k1", "v1")).toBe(signed("k1", "v1"));
    expect(signed("k2", "v1")).not.toBe(signed("k1", "v1"));
    expect(signed("k1", "v2")).not.toBe(signed("k1", "v1"));
  });
});
