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

/** القرار 177: جلسة الموظف على مضيف النادي وحده، فمسودة صفحتي يلا ستارت تُعاين عليه. */
describe("معاينة صفحتي يلا ستارت القانونيتين", () => {
  const onClub = (pathname: string, hasPreviewCookie: boolean) =>
    decideByHost(PUBLIC_HOSTS, {
      ...{ host: "club.example", method: "GET", pathname, search: "" },
      ...{ hasPurchaseCookie: false, hasPreviewCookie },
    }).kind;

  it("بكوكي المعاينة تُعرضان على مضيف النادي، وبدونها تحويل إلى مضيفها", () => {
    for (const path of ["/online/terms", "/online/returns", "/ar/online/terms"]) {
      expect(onClub(path, true)).toBe("pass");
      expect(onClub(path, false)).toBe("redirect");
    }
  });

  it("وما سواهما من يلا ستارت يُحوَّل ولو بالكوكي", () => {
    for (const path of ["/online", "/online/today", "/online/terms/x"]) {
      expect(onClub(path, true)).toBe("redirect");
    }
  });
});
