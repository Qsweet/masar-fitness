import { describe, expect, it } from "vitest";
import { adIdentifiersFor, analyticsIdentifiersFor, consentOf, touchFor } from "./stamp-order";

describe("اختيار الخصوصية المختوم مع الطلب (القرار 216)", () => {
  const consent = (value: string | undefined) => consentOf(() => value);

  it("من لم يختر: الفئتان بلا نسخة ولا وقت، فلا يُقرأ كموافقة صريحة", () => {
    expect(consent(undefined)).toEqual({ analytics: true, ads: true, version: null, at: null });
  });

  it("من اختار يُختم اختياره ووقته، ومن رفض لا يُرسل له شيء", () => {
    const at = new Date(1_800_000_000_000);
    expect(consent("v2.a1.m0.1800000000")).toEqual({ analytics: true, ads: false, version: 2, at });
    expect(consent("v1.a0.m0.1800000000")).toEqual({
      analytics: false,
      ads: false,
      version: 1,
      at,
    });
    expect(consent("x")).toEqual({ analytics: false, ads: false, version: null, at: null });
  });
});

describe("اللمسة المختومة مع الطلب", () => {
  const touch = { values: { utm_source: "snap", ScCid: "7b3a" }, at: 1, landing: "/" };

  it("بلا موافقة الإعلانات: الحملة وحدها، ومعها كما هي", () => {
    expect(touchFor(touch, false)).toEqual({ values: { utm_source: "snap" }, at: 1, landing: "/" });
    expect(touchFor(touch, true)).toEqual(touch);
    expect(touchFor({ values: { gclid: "x1" }, at: 1 }, false)).toBeNull();
    expect(touchFor(undefined, true)).toBeNull();
  });
});

describe("كوكيات OpenAI مع الطلب (مراجعة القرار 93، L1)", () => {
  const cookies: Record<string, string> = {
    __oppref: "op/pref+cookie=",
    __obref: "123e4567-e89b-42d3-a456-426614174000",
  };
  const read = (name: string) => cookies[name];

  it("بموافقة الإعلانات: __oppref كما هو و__obref؛ وبلاها لا شيء", () => {
    expect(adIdentifiersFor(true, read, new Headers())).toMatchObject({
      oppref: "op/pref+cookie=",
      obref: "123e4567-e89b-42d3-a456-426614174000",
    });
    expect(adIdentifiersFor(false, read, new Headers())).toMatchObject({
      oppref: null,
      obref: null,
    });
  });

  it("__oppref بمحرف تحكم أو فوق 512 لا يُختم", () => {
    const bad = (value: string) => adIdentifiersFor(true, () => value, new Headers()).oppref;
    expect(bad("a\u0007b")).toBeNull();
    expect(bad("x".repeat(513))).toBeNull();
  });
});

describe("معرّفا GA4 مع الطلب (القرار 172)", () => {
  const cookies: Record<string, string> = {
    _ga: "GA1.1.1234567890.1700000000",
    _ga_ABC1234: "GS2.1.s1766700000$o3$g1$t1766700120$j60$l0$h0",
    _ga_OTHER99: "GS2.1.s1766600000$o1$g0$t1766600000$j60$l0$h0",
  };
  const read = (name: string) => cookies[name];

  it("بموافقة التحليلات: العميل من _ga والجلسة من كوكي معرّف القياس المفعّل وحده", () => {
    expect(analyticsIdentifiersFor(true, read, "G-ABC1234")).toEqual({
      gaClientId: "1234567890.1700000000",
      gaSessionId: "1766700000",
    });
  });

  it("بلا موافقة التحليلات: لا عميل ولا جلسة ولو وُجد الكوكيان", () => {
    expect(analyticsIdentifiersFor(false, read, "G-ABC1234")).toEqual({
      gaClientId: null,
      gaSessionId: null,
    });
  });

  it("بلا معرّف قياس مفعّل، أو بكوكي جلسة غائب أو مشوَّه: العميل وحده بلا جلسة مختلقة", () => {
    const clientOnly = { gaClientId: "1234567890.1700000000", gaSessionId: null };
    expect(analyticsIdentifiersFor(true, read, undefined)).toEqual(clientOnly);
    expect(analyticsIdentifiersFor(true, read, "G-NOCOOKIE")).toEqual(clientOnly);
    const broken = (name: string) => (name === "_ga_ABC1234" ? "GS2.1.sabc$o3" : cookies[name]);
    expect(analyticsIdentifiersFor(true, broken, "G-ABC1234")).toEqual(clientOnly);
  });

  it("الصيغة القديمة GS1 تُقرأ كذلك", () => {
    const old = (name: string) =>
      name === "_ga_ABC1234" ? "GS1.1.1766700000.3.1.1766700120.60.0.0" : cookies[name];
    expect(analyticsIdentifiersFor(true, old, "G-ABC1234").gaSessionId).toBe("1766700000");
  });
});
