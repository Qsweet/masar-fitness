// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type { SitemapUrl } from "./entries";
import { escapeXml, sitemapIndexXml, urlsetXml } from "./xml";

const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const NS_XHTML = "http://www.w3.org/1999/xhtml";
const NS_IMAGE = "http://www.google.com/schemas/sitemap-image/1.1";
/** W3C Datetime كما يقبله بروتوكول الخرائط: تاريخ، أو لحظة كاملة بمنطقتها. */
const W3C_DATETIME = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/u;

/** يحلّل XML تحليلًا صارمًا: أي خلل في التكوين يُرجع parsererror فيفشل الاختبار. */
function parse(xml: string): Document {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
  return document;
}

function texts(parent: Element | Document, namespace: string, tag: string): string[] {
  return Array.from(parent.getElementsByTagNameNS(namespace, tag), (node) => node.textContent);
}

const URLS: SitemapUrl[] = [
  {
    loc: "https://example.com/",
    lastmod: "2026-11-20T08:00:00.000Z",
    alternates: {
      ar: "https://example.com/",
      en: "https://example.com/en",
      "x-default": "https://example.com/",
    },
    images: ["https://example.com/_next/static/media/pool.jpg?a=1&b=2"],
  },
  { loc: "https://example.com/privacy", alternates: { ar: "https://example.com/privacy" } },
  {
    loc: "https://example.com/blog/a",
    lastmod: "2026-11-12",
    alternates: { ar: "https://example.com/blog/a" },
  },
];

describe("urlsetXml", () => {
  const document = parse(urlsetXml(URLS));
  const root = document.documentElement;

  it("XML صالح بترويسته وجذر urlset في فضاء أسماء البروتوكول", () => {
    expect(urlsetXml(URLS).startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(root.localName).toBe("urlset");
    expect(root.namespaceURI).toBe(NS);
  });

  it("كل url فيه loc واحد مطلق، وعناصره من الفضاءات المعلنة وحدها", () => {
    const urls = Array.from(root.children);
    expect(urls).toHaveLength(URLS.length);
    for (const url of urls) {
      expect(url.localName).toBe("url");
      expect(texts(url, NS, "loc")).toHaveLength(1);
      expect(() => new URL(texts(url, NS, "loc")[0] ?? "")).not.toThrow();
      for (const child of Array.from(url.children)) {
        expect([NS, NS_XHTML, NS_IMAGE]).toContain(child.namespaceURI);
        expect(["loc", "lastmod", "link", "image"]).toContain(child.localName);
      }
    }
    expect(texts(document, NS, "loc")).toEqual(URLS.map((url) => url.loc));
  });

  it("lastmod بصيغة W3C، ويغيب حين لا يُعرف؛ ولا priority ولا changefreq", () => {
    const stamps = texts(document, NS, "lastmod");
    expect(stamps).toEqual(["2026-11-20T08:00:00.000Z", "2026-11-12"]);
    for (const stamp of stamps) {
      expect(stamp).toMatch(W3C_DATETIME);
    }
    expect(texts(document, NS, "priority")).toEqual([]);
    expect(texts(document, NS, "changefreq")).toEqual([]);
  });

  it("بدائل اللغة xhtml:link بسماتها الثلاث", () => {
    const links = Array.from(root.children[0]?.getElementsByTagNameNS(NS_XHTML, "link") ?? []);
    expect(
      links.map((link) => [
        link.getAttribute("rel"),
        link.getAttribute("hreflang"),
        link.getAttribute("href"),
      ]),
    ).toEqual([
      ["alternate", "ar", "https://example.com/"],
      ["alternate", "en", "https://example.com/en"],
      ["alternate", "x-default", "https://example.com/"],
    ]);
  });

  it("الصور image:image بـimage:loc، والرابط ذو «&» مرمَّز ويُقرأ كما هو", () => {
    expect(texts(document, NS_IMAGE, "loc")).toEqual([
      "https://example.com/_next/static/media/pool.jpg?a=1&b=2",
    ]);
    expect(urlsetXml(URLS)).toContain("pool.jpg?a=1&amp;b=2");
  });
});

describe("sitemapIndexXml", () => {
  it("جذر sitemapindex، ولكل قسم loc وlastmod اختياري", () => {
    const xml = sitemapIndexXml([
      { loc: "https://example.com/sitemaps/pages.xml", lastmod: "2026-11-20T08:00:00.000Z" },
      { loc: "https://example.com/sitemaps/blog.xml" },
    ]);
    const document = parse(xml);
    expect(document.documentElement.localName).toBe("sitemapindex");
    expect(document.documentElement.namespaceURI).toBe(NS);
    expect(Array.from(document.documentElement.children, (node) => node.localName)).toEqual([
      "sitemap",
      "sitemap",
    ]);
    expect(texts(document, NS, "loc")).toEqual([
      "https://example.com/sitemaps/pages.xml",
      "https://example.com/sitemaps/blog.xml",
    ]);
    expect(texts(document, NS, "lastmod")).toEqual(["2026-11-20T08:00:00.000Z"]);
  });
});

describe("escapeXml", () => {
  it("يرمّز المحارف الخمسة فلا يخرج نص من عنصره ولا سمته", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });
});
