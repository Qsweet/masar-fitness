import type { SitemapIndexItem, SitemapUrl } from "./entries";

/**
 * كتابة XML خرائط الموقع (sitemaps.org/protocol.html، ووثائق Google لبدائل اللغة وصور الخريطة، قراءة
 * 2026-11-28): `urlset` بـ`loc` و`lastmod` الاختياري، وبدائل اللغة `xhtml:link`، والصور `image:image`
 * بـ`image:loc` وحده (بقية وسوم الصور أُلغيت). كل قيمة تُرمَّز، فرابط فيه «&» لا يكسر الملف.
 */
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>';
const NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const NS_XHTML = "http://www.w3.org/1999/xhtml";
const NS_IMAGE = "http://www.google.com/schemas/sitemap-image/1.1";

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ESCAPES[character] ?? character);
}

function urlXml(url: SitemapUrl): string {
  const alternates = Object.entries(url.alternates).map(
    ([lang, href]) =>
      `<xhtml:link rel="alternate" hreflang="${escapeXml(lang)}" href="${escapeXml(href)}"/>`,
  );
  const images = (url.images ?? []).map(
    (image) => `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`,
  );
  return [
    "<url>",
    `<loc>${escapeXml(url.loc)}</loc>`,
    ...(url.lastmod === undefined ? [] : [`<lastmod>${escapeXml(url.lastmod)}</lastmod>`]),
    ...alternates,
    ...images,
    "</url>",
  ].join("");
}

export function urlsetXml(urls: readonly SitemapUrl[]): string {
  return [
    XML_HEAD,
    `<urlset xmlns="${NS}" xmlns:xhtml="${NS_XHTML}" xmlns:image="${NS_IMAGE}">`,
    ...urls.map(urlXml),
    "</urlset>",
    "",
  ].join("\n");
}

export function sitemapIndexXml(items: readonly SitemapIndexItem[]): string {
  return [
    XML_HEAD,
    `<sitemapindex xmlns="${NS}">`,
    ...items.map((item) =>
      [
        "<sitemap>",
        `<loc>${escapeXml(item.loc)}</loc>`,
        ...(item.lastmod === undefined ? [] : [`<lastmod>${escapeXml(item.lastmod)}</lastmod>`]),
        "</sitemap>",
      ].join(""),
    ),
    "</sitemapindex>",
    "",
  ].join("\n");
}
