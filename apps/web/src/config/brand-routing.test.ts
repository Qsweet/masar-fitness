import { describe, expect, it } from "vitest";
import { brandHosts } from "./brand-hosts";
import { decideByHost } from "./brand-routing";
import { CACHED_PHOTO_PATHS } from "./public-photos";

const PUBLIC_HOSTS = brandHosts("https://club.example", "yalla.example");

function decide(host: string | null, pathname: string) {
  return decideByHost(PUBLIC_HOSTS, {
    host,
    method: "GET",
    pathname,
    search: "",
    hasPurchaseCookie: false,
  });
}

/** القرار 156: محسّن الصور يقرأ ملفات `public/` بطلب داخلي بلا مضيف. */
describe("طلب بلا مضيف على الموقع العام", () => {
  it.each([
    "/online/training.webp",
    "/online/yalla-start-lime-holo-hero.jpg",
    "/store/offer.webp",
    "/media/hero.jpg",
  ])("صورة عامة تمر: %s", (pathname) => {
    expect(decide(null, pathname)).toEqual({ kind: "pass" });
  });

  it.each(["/", "/online", "/online/status", "/admin", "/account", "/online/a/b.webp"])(
    "وغير الصور يبقى مرفوضًا: %s",
    (pathname) => {
      expect(decide(null, pathname)).toEqual({ kind: "not-found" });
    },
  );

  it.each([null, "club.example", "yalla.example"])(
    "كل صورة مخزَّنة (القرار 160) تُخدَّم بلا تحويل على %s",
    (host) => {
      const refused = CACHED_PHOTO_PATHS.filter((path) => decide(host, path).kind !== "pass");
      expect(refused).toEqual([]);
    },
  );

  it("والمضيف المجهول مرفوض حتى للصور", () => {
    expect(decide("evil.test", "/online/training.webp")).toEqual({ kind: "not-found" });
  });
});
