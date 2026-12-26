import { describe, expect, it } from "vitest";
import { leadsToPrivatePage } from "./private-links";

const ORIGIN = "https://example.com";
const click = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};
const link = (path: string, origin = ORIGIN) => ({
  href: `${origin}${path}`,
  origin,
  target: "",
  download: false,
});

describe("رابط من صفحة فيها وسوم إلى صفحة خاصة", () => {
  it.each(["/programs/rehab", "/en/programs/rehab", "/checkout/rehab-8", "/account"])(
    "%s يُفتح صفحةً كاملة",
    (path) => {
      expect(leadsToPrivatePage(click, link(path), ORIGIN)).toBe(true);
    },
  );

  it("الصفحة العامة وموقع آخر كما هما", () => {
    expect(leadsToPrivatePage(click, link("/programs/adult-swimming"), ORIGIN)).toBe(false);
    expect(leadsToPrivatePage(click, link("/account", "https://other.test"), ORIGIN)).toBe(false);
  });

  it.each([
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
    { defaultPrevented: true },
  ])("نافذة أخرى أو نقرة عولجت (%o): للمتصفح", (change) => {
    expect(leadsToPrivatePage({ ...click, ...change }, link("/account"), ORIGIN)).toBe(false);
  });

  it("target أو download: للمتصفح", () => {
    expect(leadsToPrivatePage(click, { ...link("/account"), target: "_blank" }, ORIGIN)).toBe(
      false,
    );
    expect(leadsToPrivatePage(click, { ...link("/account"), download: true }, ORIGIN)).toBe(false);
    expect(leadsToPrivatePage(click, { ...link("/account"), target: "_self" }, ORIGIN)).toBe(true);
  });
});
