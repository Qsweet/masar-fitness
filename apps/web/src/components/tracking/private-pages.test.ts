import { describe, expect, it } from "vitest";
import { isPrivatePath, withoutPersonalParams } from "./private-pages";

describe("ما لا تراه منصات الإعلان", () => {
  it("صفحات المشترك والاستبيان خاصة، وصفحات البيع والنادي لا", () => {
    for (const path of ["/online/today", "/online/survey/health", "/online/sign-in"]) {
      expect(isPrivatePath(path)).toBe(true);
    }
    for (const path of ["/", "/trial", "/online", "/online/program/be-strong", "/online/status"]) {
      expect(isPrivatePath(path)).toBe(false);
    }
  });

  it("يحذف إجابات التخصيص ويبقي معرّفات الحملة", () => {
    const href =
      "https://x.test/online/program/a?weight=80&stage=pregnant&age=30&ScCid=abc&utm_source=snap";
    expect(withoutPersonalParams(href)).toBe(
      "https://x.test/online/program/a?ScCid=abc&utm_source=snap",
    );
    expect(withoutPersonalParams("https://x.test/?ScCid=abc")).toBeNull();
  });
});
