import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { TabBar } from "./tab-bar";

/** تبويبات الهاتف (قرار المالك، القرار 153): شريط قصير بلا البرامج والمدونة وواتساب. */
function markup(showOnline: boolean, locale: Locale = "ar", path = "/"): string {
  const props = { locale, path, showOnline, dictionary: defaultDictionary(locale) };
  return renderToStaticMarkup(createElement(TabBar, props));
}

function tabs(html: string): string[] {
  return Array.from(
    html.matchAll(/<a[^>]*href="([^"]+)".*?<\/a>/g),
    (match) => `${match[1] ?? ""} ${match[0].replace(/<[^>]+>/g, "")}`,
  );
}

describe("شريط التبويب على الهاتف", () => {
  it("أربعة تبويبات والمنصة مغلقة، بترتيب المالك", () => {
    expect(tabs(markup(false))).toEqual([
      "/ الرئيسية",
      "/memberships العضويات",
      "/trial تجربة مجانية",
      "/account حسابي",
    ]);
  });

  it("يلا ستارت في الوسط والمنصة مفتوحة، بأسماء القاموس في اللغتين", () => {
    expect(tabs(markup(true))[2]).toBe("/online يلا ستارت");
    expect(tabs(markup(true, "en"))).toEqual([
      "/en Home",
      "/en/memberships Memberships",
      "/online Yalla Start",
      "/en/trial Free Trial",
      "/en/account Account",
    ]);
  });

  it("التبويب النشط واحد: صفحته أو ما تحتها، ولا نشط في صفحة خارج الشريط", () => {
    const active = (path: string) => markup(true, "ar", path).match(/aria-current="page"/g) ?? [];
    expect(active("/")).toHaveLength(1);
    expect(active("/memberships/one-year")).toHaveLength(1);
    expect(active("/blog")).toHaveLength(0);
  });
});
