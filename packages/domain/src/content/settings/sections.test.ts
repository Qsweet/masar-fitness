import { describe, expect, it } from "vitest";
import type { SettingIssue } from "./check";
import { checkSections, HOME_SECTION_IDS, visibleSections } from "./defs/home";
import { SETTINGS } from "./registry";

function reasons(issues: readonly SettingIssue[]): string[] {
  return issues.map((issue) => `${issue.field}:${issue.reason}`);
}

describe("أقسام الرئيسية", () => {
  const all = HOME_SECTION_IDS.map((id) => ({ id, visible: true }));

  it("الترتيب الكامل مقبول، والظاهر بترتيبه", () => {
    const value = { items: [...all].reverse() };
    expect(checkSections(value)).toEqual([]);
    expect(visibleSections(value)[0]).toBe("cta");
  });

  it("قسم ناقص أو مكرر مرفوض", () => {
    expect(reasons(checkSections({ items: all.slice(1) }))).toEqual([
      "items:settings.sections_incomplete",
    ]);
    const doubled = [...all.slice(1), { id: "faq" as const, visible: true }];
    expect(checkSections({ items: doubled })).toHaveLength(1);
  });

  it("لقطة أقدم بلا قسم العروض: يُضاف ظاهرًا قبل الاشتراكات ويبقى ترتيب المالك", () => {
    const old = all.filter((item) => item.id !== "offers").reverse();
    const read = SETTINGS["home.sections"].read({ friendsOffer: true, items: old });
    const ids = read?.items.map((item) => item.id) ?? [];
    expect(ids.indexOf("offers")).toBe(ids.indexOf("plans") - 1);
    expect(ids[0]).toBe("cta");
    expect(read === null ? [] : checkSections(read)).toEqual([]);
  });

  it("ترتيب محفوظ قبل 2027 يأخذ الترتيب الجديد بلا حفظ، ويبقى ما أخفاه المالك مخفيًا", () => {
    const before = [
      "highlights",
      "goals",
      "facilities",
      "stats",
      "offers",
      "plans",
      "about",
      "services",
      "team",
      "reviews",
      "faq",
      "hours",
      "cta",
      "contact",
    ].map((id) => ({ id, visible: id !== "services" }));
    const read = SETTINGS["home.sections"].read({ items: before });
    expect(read?.items.map((item) => item.id)).toEqual(HOME_SECTION_IDS);
    expect(read?.items.filter((item) => !item.visible).map((item) => item.id)).toEqual([
      "services",
    ]);
    expect(read === null ? [] : checkSections(read)).toEqual([]);
  });

  it("ترتيب حُفظ بعد الدفعة الأولى: يخرج «من نحن» و«التواصل» وحدهما، والإلزامي يظهر ولو أُخفي", () => {
    const saved = ["cta", "about", "hours", "contact", "plans"].map((id) => ({
      id,
      visible: id !== "hours" && id !== "cta",
    }));
    const read = SETTINGS["home.sections"].read({ items: saved });
    const ids = read?.items.map((item) => item.id) ?? [];
    expect(ids.indexOf("cta")).toBeLessThan(ids.indexOf("hours"));
    expect(ids).toHaveLength(HOME_SECTION_IDS.length);
    expect(read?.items.filter((item) => !item.visible).map((item) => item.id)).toEqual(["cta"]);
  });

  it("ترتيب حفظه المالك بعد 2027 يبقى كما هو", () => {
    const mine = { items: [...all].reverse() };
    expect(SETTINGS["home.sections"].read(mine)).toEqual(mine);
  });

  it("الإلزامي لا يُخفى", () => {
    const items = all.map((item) => (item.id === "hours" ? { ...item, visible: false } : item));
    expect(reasons(checkSections({ items }))).toEqual([
      "items.7.visible:settings.section_required",
    ]);
  });
});
