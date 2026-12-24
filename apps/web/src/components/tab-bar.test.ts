import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { TabBar } from "./tab-bar";

/** تبويبات الهاتف (القرار 153): البرامج والمدونة وواتساب عادت، والتجربة المجانية وحسابي باقيان بعدها. */
const CHAT = "https://wa.me/966500000000";
const base = { locale: "ar", path: "/", dictionary: defaultDictionary("ar") } as const;

function hrefs(markup: string): string[] {
  return Array.from(markup.matchAll(/href="([^"]+)"/g), (match) => match[1] ?? "");
}

function tabHrefs(showBlog: boolean, showOnline: boolean): string[] {
  const props = { ...base, showBlog, showOnline, whatsappHref: CHAT };
  return hrefs(renderToStaticMarkup(createElement(TabBar, props)));
}

describe("شريط التبويب على الهاتف", () => {
  it("المستعادة الثلاثة بعد الرئيسية والعضويات، ثم التجربة المجانية وحسابي", () => {
    expect(tabHrefs(true, false)).toEqual([
      "/",
      "/memberships",
      "/#services",
      "/blog",
      CHAT,
      "/trial",
      "/account",
    ]);
  });

  it("يلا ستارت تبويب إضافي لا يزيح غيره، والمدونة تختفي بلا مقال ظاهر", () => {
    expect(tabHrefs(true, true)).toHaveLength(8);
    expect(tabHrefs(false, false)).not.toContain("/blog");
  });
});
