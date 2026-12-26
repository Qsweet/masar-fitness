import { describe, expect, it } from "vitest";
import {
  foldsCookie,
  knownFolds,
  NAV_FOLDS_COOKIE,
  parseFolds,
  readFoldsCookie,
  serializeFolds,
  toggleFold,
} from "./nav-folds";

describe("المجموعات المطوية في تنقل اللوحة", () => {
  it("تُقرأ من الكوكي وتُكتب بترتيب ثابت", () => {
    const folds = parseFolds("online.blog");
    expect([...folds]).toEqual(["online", "blog"]);
    expect(serializeFolds(folds)).toBe("blog.online");
  });

  it("قيمة فارغة أو معبوث بها لا تطوي شيئًا غير معرّف سليم", () => {
    expect(parseFolds(undefined).size).toBe(0);
    expect(parseFolds("").size).toBe(0);
    expect([...parseFolds("blog.<script>.Sales.content")]).toEqual(["blog", "content"]);
  });

  it("الخادم يمرر المعرّفات المعروفة وحدها، وبحدّ للطول والعدد", () => {
    const known = ["general", "sales", "blog"];
    expect(knownFolds("blog.zzz.sales.<x>", known)).toBe("blog.sales");
    expect(knownFolds(undefined, known)).toBe("");
    const long = `${"a".repeat(500)}.blog`;
    expect(knownFolds(long, known)).toBe("");
    const many = Array.from({ length: 40 }, (_, index) => "abcdefghijklmnopqrstuvwxyz"[index % 26]);
    expect(parseFolds(many.join(".")).size).toBeLessThanOrEqual(16);
  });

  it("التبديل يطوي ثم يبسط ولا يغيّر الأصل", () => {
    const none = parseFolds("");
    const folded = toggleFold(none, "sales");
    expect(none.size).toBe(0);
    expect([...folded]).toEqual(["sales"]);
    expect(toggleFold(folded, "sales").size).toBe(0);
  });

  it("الكوكي بمسار اللوحة وحدها، ويُقرأ من نص كوكيات المتصفح", () => {
    const cookie = foldsCookie(parseFolds("blog"), true);
    expect(cookie).toContain(`${NAV_FOLDS_COOKIE}=blog; Path=/admin;`);
    expect(cookie).toContain("SameSite=Lax; Secure");
    expect(foldsCookie(parseFolds(""), false)).not.toContain("Secure");
    expect(readFoldsCookie(`a=1; ${NAV_FOLDS_COOKIE}=blog.sales; b=2`)).toBe("blog.sales");
    expect(readFoldsCookie("a=1")).toBe("");
  });
});
