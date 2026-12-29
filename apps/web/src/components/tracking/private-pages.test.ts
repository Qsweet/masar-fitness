import { describe, expect, it } from "vitest";
import { isPrivatePage, isUnrecordedPage, withoutPreferences } from "./private-pages";

const at = (path: string) => `https://x.test${path}`;

describe("ما لا تراه منصات الإعلان", () => {
  it.each(["/online/today", "/online/survey", "/online/status", "/account", "/checkout/orders/a"])(
    "لا وسوم في %s",
    (path) => {
      expect(isPrivatePage(at(path))).toBe(true);
    },
  );

  it.each([
    "/",
    "/trial",
    "/online",
    "/online/program/be-strong?goal=fitness",
    "/checkout/one-year",
  ])("%s تُقاس", (path) => {
    expect(isPrivatePage(at(path))).toBe(false);
  });

  it.each(["weight=80", "age=30", "activity=low", "stage=pregnant"])(
    "عنوان فيه %s لا تُحمَّل فيه وسوم",
    (query) => {
      expect(isPrivatePage(at(`/online/program/a?${query}`))).toBe(true);
    },
  );

  it.each(["/trial", "/en/trial", "/tools/fitness-assessment", "/partner", "/account"])(
    "لا تسجيل تصفح في %s",
    (path) => {
      expect(isUnrecordedPage(at(path))).toBe(true);
    },
  );

  it.each(["/", "/memberships", "/checkout/one-year", "/cart", "/trials"])(
    "%s يُسجَّل تصفحها",
    (path) => {
      expect(isUnrecordedPage(at(path))).toBe(false);
    },
  );

  it("يحذف التفضيلات ويبقي معرّفات الحملة", () => {
    expect(withoutPreferences(at("/online/program/a?goal=fitness&gender=female&ScCid=abc"))).toBe(
      at("/online/program/a?ScCid=abc"),
    );
    expect(withoutPreferences(at("/?ScCid=abc"))).toBeNull();
  });
});
