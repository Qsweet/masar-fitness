import { describe, expect, it } from "vitest";
import { leadsToPrivatePage, leavesPrivatePage } from "./private-links";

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

describe("رابط يخرج من صفحة خاصة", () => {
  const page = (path: string) => ({ href: `${ORIGIN}${path}`, origin: ORIGIN });

  it("إلى صفحة عامة: صفحة كاملة، فيعود القياس معها", () => {
    expect(leavesPrivatePage(click, link("/memberships"), page("/programs/rehab"))).toBe(true);
  });

  it("إلى صفحة خاصة أو قسم في الصفحة نفسها أو موقع آخر أو نافذة أخرى: كما هو", () => {
    const from = page("/programs/rehab");
    expect(leavesPrivatePage(click, link("/account"), from)).toBe(false);
    expect(leavesPrivatePage(click, link("/programs/rehab#packages"), from)).toBe(false);
    expect(leavesPrivatePage(click, link("/", "https://wa.me"), from)).toBe(false);
    expect(leavesPrivatePage({ ...click, ctrlKey: true }, link("/"), from)).toBe(false);
  });

  it("من صفحة عامة: تنقل داخلي", () => {
    expect(leavesPrivatePage(click, link("/memberships"), page("/"))).toBe(false);
  });
});
