import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { defaultDictionary } from "@/i18n/dictionaries";
import { PortalHeader } from "./account/portal-header";
import { SiteHeader } from "./site-header";
import { TabBar } from "./tab-bar";

/** رابط ‎/online‎ في الترويسة وشريط التبويب وحساب المشترك: يظهر والمنصة مفتوحة فقط، وإلا فهو 404. */
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
// الشعار صورة مستوردة بلا أبعاد خارج بناء Next، ولا شأن له بالروابط
vi.mock("@/components/ui/logo", () => ({ Logo: () => null }));

const dictionary = defaultDictionary("ar");
const ONLINE_LINK = /href="\/online"/g;
const STORE_LINK = /href="\/store"/g;

function header(showOnline: boolean, showStore = false) {
  return createElement(SiteHeader, {
    locale: "ar",
    path: "/",
    joinHref: "#plans",
    showBlog: false,
    showOnline,
    showStore,
    cart: null,
    theme: "dark",
    dictionary,
  });
}

function tabBar(showOnline: boolean) {
  const props = { locale: "ar", path: "/", dictionary } as const;
  return createElement(TabBar, { ...props, showOnline });
}

function portal(showOnline: boolean) {
  return createElement(PortalHeader, {
    locale: "ar",
    copy: dictionary.memberPortal,
    displayName: "عضو",
    maskedPhone: "05•••••000",
    onLogout: () => undefined,
    showOnline,
  });
}

describe("روابط يلا ستارت حسب حالة المنصة", () => {
  it.each([
    ["الترويسة (وقائمة الهاتف)", header, 2],
    ["شريط التبويب", tabBar, 1],
    ["حساب المشترك", portal, 1],
  ])("%s", (_name, view, links) => {
    expect(renderToStaticMarkup(view(true)).match(ONLINE_LINK)).toHaveLength(links);
    expect(renderToStaticMarkup(view(false)).match(ONLINE_LINK)).toBeNull();
  });
});

/** رابط المتجر في الترويسة وقائمة الهاتف: يظهر وفيه عرض مفعّل فقط، وإلا فصفحته تقول «قريبًا». */
describe("رابط المتجر حسب حالة العروض", () => {
  it.each([
    [true, 2],
    [false, 0],
  ])("showStore=%s ⇒ %i رابطًا (الترويسة وقائمة الهاتف)", (showStore, count) => {
    const html = renderToStaticMarkup(header(false, showStore));
    expect(html.match(STORE_LINK) ?? []).toHaveLength(count);
  });
});
