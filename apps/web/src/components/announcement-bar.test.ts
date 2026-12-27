import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnouncementBar } from "./announcement-bar";

const labels = { label: "إعلان", dismiss: "إخفاء" };

function bar(text: string, label: string): string {
  const link = { href: "/memberships", label, external: false };
  const view = { text, link, dismissible: true, key: "k" };
  return renderToStaticMarkup(createElement(AnnouncementBar, { view, labels }));
}

describe("نص الشريط ورابطه", () => {
  it("المتطابقان يُكتبان مرة واحدة، رابطًا", () => {
    const html = bar("عرض الاشتراكات", "عرض الاشتراكات");
    expect(html.split("عرض الاشتراكات")).toHaveLength(2);
    expect(html).toContain('href="/memberships"');
  });

  it("المختلفان يظهران معًا", () => {
    const html = bar("عرض الاشتراكات", "شاهد الباقات");
    expect(html).toContain("<span>عرض الاشتراكات</span>");
    expect(html).toContain("شاهد الباقات");
  });
});
