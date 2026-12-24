import { describe, expect, it } from "vitest";
import { findFlipRisks, type Declaration, type Hit } from "./detect";
import { physicalProperty, prepareSelector, specificity, splitSelectorList } from "./selector";

const rule = (chunk: string, selector: string, value: string, media = ""): Declaration => ({
  chunk,
  selector,
  value,
  media,
  important: false,
  specificity: specificity(selector),
  states: prepareSelector(selector).states,
});
const hit = (...declarations: number[]): Hit => ({ page: "/a", property: "x", declarations });
const always = () => true;

describe("محدِّدات حارس ترتيب CSS", () => {
  it("يحسب الخصوصية", () => {
    expect(specificity(".block > * + *")).toEqual([0, 1, 0]);
    expect(specificity(".block > * + aside")).toEqual([0, 1, 1]);
    expect(specificity("html[data-admin] :focus-visible")).toEqual([0, 2, 1]);
    expect(specificity(".actions > :where(:not(.sr-only))")).toEqual([0, 1, 0]);
    expect(specificity("#a .b:is(.c, #d)")).toEqual([2, 1, 0]);
  });

  it("يجرّد الحالات والعناصر الزائفة للمطابقة", () => {
    expect(splitSelectorList(".a:is(.b, .c), .d")).toEqual([".a:is(.b, .c)", ".d"]);
    expect(prepareSelector(".a > :hover::before")).toEqual({
      query: ".a > *",
      pseudo: "::before",
      states: ["hover"],
    });
    expect(prepareSelector(".a:not(:disabled)")).toMatchObject({ query: ".a", states: [] });
    expect(physicalProperty("margin-block-start", true)).toBe("margin-top");
    expect(physicalProperty("padding-inline-start", true)).toBe("padding-right");
  });
});

describe("كشف خطر انقلاب الترتيب", () => {
  it("يبلّغ عن زوج متساوي الخصوصية من ملفين بقيمتين", () => {
    const rules = [rule("one.css", ".narrow", "640px"), rule("two.css", ".container", "1280px")];
    const risks = findFlipRisks(rules, [hit(0, 1), hit(0, 1)], always);
    expect(risks).toHaveLength(1);
    expect(risks[0]?.pages).toEqual(["/a"]);
  });

  it("لا يبلّغ عن ملف واحد أو قيمة واحدة أو خصوصيتين أو شرطين لا يجتمعان", () => {
    const base = rule("one.css", ".a", "1");
    for (const other of [
      rule("one.css", ".b", "2"),
      rule("two.css", ".b", "1"),
      rule("two.css", "p.b", "2"),
    ]) {
      expect(findFlipRisks([base, other], [hit(0, 1)], always)).toEqual([]);
    }
    expect(findFlipRisks([base, rule("two.css", ".b", "2")], [hit(0, 1)], () => false)).toEqual([]);
  });

  it("قاعدة أعلى تسري معهما تحسم الزوج، ولا تحسمه إن احتاجت حالة ليست فيهما", () => {
    const pair = [rule("one.css", ".ask", "a"), rule("two.css", ":focus-visible", "b")];
    const hits = [hit(0, 1, 2)];
    const strong = rule("one.css", ".ask:focus-visible", "c");
    expect(findFlipRisks([...pair, strong], hits, always)).toEqual([]);
    const hover = rule("one.css", ".ask:hover", "c");
    expect(findFlipRisks([...pair, hover], hits, always)).toHaveLength(1);
  });
});
