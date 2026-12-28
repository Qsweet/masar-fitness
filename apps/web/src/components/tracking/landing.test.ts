import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Landing from "./landing";

const SITE = "https://club.example";
const consent = (ads: boolean) => ({ analytics: true, ads, version: 1, at: 1 });
let landing: typeof Landing;

beforeEach(async () => {
  vi.resetModules();
  landing = await import("./landing");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** الزائر في هذا العنوان الآن ووافق. */
function missedAt(href: string, ads: boolean) {
  vi.stubGlobal("window", { location: { href } });
  return landing.missedLanding(consent(ads));
}

describe("صفحة الدخول من إعلان (القرار 210)", () => {
  it("من وافق في صفحة لاحقة يبقى معرّف إعلانه وصفحة دخوله", () => {
    landing.rememberLanding(`${SITE}/?gclid=g-1&utm_campaign=search#plans`, "الرئيسية");
    landing.rememberLanding(`${SITE}/memberships`, "الاشتراكات");
    expect(landing.landingSearch("")).toBe("?gclid=g-1&utm_campaign=search");
    expect(missedAt(`${SITE}/memberships`, true)).toEqual({
      href: `${SITE}/?gclid=g-1&utm_campaign=search`,
      title: "الرئيسية",
    });
  });

  it("من وافق وهو في صفحة الدخول لا تُرسل له مرتين", () => {
    landing.rememberLanding(`${SITE}/?gclid=g-1`, "");
    expect(missedAt(`${SITE}/?gclid=g-1#plans`, true)).toBeNull();
  });

  it("بلا موافقة الإعلانات: الحملة وحدها، ولا معرّف نقر", () => {
    landing.rememberLanding(`${SITE}/?gclid=g-1&wbraid=w-1&utm_source=google`, "");
    expect(missedAt(`${SITE}/faq`, false)?.href).toBe(`${SITE}/?utm_source=google`);
  });

  it("بلا موافقة الإعلانات ولا حملة: لا شيء", () => {
    landing.rememberLanding(`${SITE}/?gclid=g-1`, "");
    expect(missedAt(`${SITE}/faq`, false)).toBeNull();
  });

  it("دخول بلا إعلان، أو برابط فيه إجابة صحية: لا يُحفظ شيء", async () => {
    landing.rememberLanding(`${SITE}/?page=2`, "");
    expect(landing.landingSearch("?a=1")).toBe("?a=1");
    vi.resetModules();
    landing = await import("./landing");
    landing.rememberLanding(`${SITE}/?gclid=g-1&weight=90`, "");
    expect(missedAt(`${SITE}/faq`, true)).toBeNull();
    expect(landing.landingSearch("")).toBe("");
  });
});
