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
    expect(visibleSections(value)[0]).toBe("contact");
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
    expect(ids[0]).toBe("contact");
    expect(read === null ? [] : checkSections(read)).toEqual([]);
  });

  it("الإلزامي لا يُخفى", () => {
    const items = all.map((item) => (item.id === "contact" ? { ...item, visible: false } : item));
    expect(reasons(checkSections({ items }))).toEqual([
      "items.13.visible:settings.section_required",
    ]);
  });
});
