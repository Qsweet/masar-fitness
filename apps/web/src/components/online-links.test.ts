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

function header(showOnline: boolean) {
  return createElement(SiteHeader, {
    locale: "ar",
    path: "/",
    joinHref: "#plans",
    showBlog: false,
    showOnline,
    cart: null,
    dictionary,
  });
}

function tabBar(showOnline: boolean) {
  const props = { locale: "ar", path: "/", showBlog: false, whatsappHref: "", dictionary } as const;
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
