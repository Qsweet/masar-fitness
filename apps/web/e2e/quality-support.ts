import type { APIRequestContext } from "@playwright/test";

/**
 * عدّة بوابات الجودة (القرار 109): قراءة خرائط الموقع، والزحف على الصفحات العامة كما يرسلها الخادم
 * (HTML خام بلا JavaScript، كما تراها الزواحف)، واستخراج ما في الرأس والبيانات المنظَّمة.
 */
export interface SitemapEntry {
  readonly loc: string;
  readonly lastmod: string | undefined;
  /** hreflang ← الرابط */
  readonly alternates: Readonly<Record<string, string>>;
}

const HTTP_OK = 200;
const ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#x27;": "'",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(?:amp|lt|gt|quot|apos|#x27);/g, (entity) => ENTITIES[entity] ?? entity);
}

function all(text: string, pattern: RegExp): RegExpMatchArray[] {
  return Array.from(text.matchAll(pattern));
}

function first(text: string, pattern: RegExp): string | undefined {
  const value = pattern.exec(text)?.[1];
  return value === undefined ? undefined : decodeEntities(value);
}

function parseUrlset(xml: string): SitemapEntry[] {
  return all(xml, /<url>(.*?)<\/url>/gs).map((match) => {
    const body = match[1] ?? "";
    const links = all(body, /<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"\/>/g);
    return {
      loc: first(body, /<loc>([^<]+)<\/loc>/) ?? "",
      lastmod: first(body, /<lastmod>([^<]+)<\/lastmod>/),
      alternates: Object.fromEntries(
        links.map((link) => [link[1] ?? "", decodeEntities(link[2] ?? "")]),
      ),
    };
  });
}

/** الفهرس ثم كل قسم فيه: أسماء الأقسام وروابطها كلها. يفشل إن لم يُرجع أحدها 200 بنوع XML. */
export async function readSitemaps(
  request: APIRequestContext,
): Promise<{ readonly segments: readonly string[]; readonly entries: readonly SitemapEntry[] }> {
  const index = await request.get("/sitemap.xml");
  if (index.status() !== HTTP_OK) {
    throw new Error(`sitemap.xml: ${String(index.status())}`);
  }
  const segments = all(await index.text(), /<sitemap><loc>([^<]+)<\/loc>/g).map((match) =>
    decodeEntities(match[1] ?? ""),
  );
  const entries: SitemapEntry[] = [];
  for (const segment of segments) {
    const response = await request.get(segment);
    const type = response.headers()["content-type"] ?? "";
    if (response.status() !== HTTP_OK || !type.includes("xml")) {
      throw new Error(`${segment}: ${String(response.status())} ${type}`);
    }
    entries.push(...parseUrlset(await response.text()));
  }
  return { segments, entries };
}

export interface PageFacts {
  readonly url: string;
  readonly status: number;
  readonly title: string | undefined;
  readonly description: string | undefined;
  readonly canonical: string | undefined;
  /** hreflang ← الرابط كما في رأس الصفحة */
  readonly alternates: Readonly<Record<string, string>>;
  /** وسم robots في الصفحة نفسها (المسودة والسلة)، غير ترويسة المعاينة العامة */
  readonly metaNoindex: boolean;
  readonly h1Count: number;
  readonly jsonLd: readonly unknown[];
  /** روابط `<a href>` الداخلية مطلقةً بلا جزء الموضع (#) */
  readonly internalLinks: readonly string[];
}

function attribute(tag: string, name: string): string | undefined {
  return first(tag, new RegExp(`\\s${name}="([^"]*)"`));
}

function headLinks(html: string): {
  canonical: string | undefined;
  alternates: Record<string, string>;
} {
  const alternates: Record<string, string> = {};
  let canonical: string | undefined;
  for (const match of all(html, /<link\s[^>]*>/g)) {
    const tag = match[0];
    const rel = attribute(tag, "rel");
    const href = attribute(tag, "href");
    const lang = attribute(tag, "hrefLang") ?? attribute(tag, "hreflang");
    if (rel === "canonical") {
      canonical = href;
    } else if (rel === "alternate" && lang !== undefined && href !== undefined) {
      alternates[lang] = href;
    }
  }
  return { canonical, alternates };
}

function internalLinks(html: string, origin: string, pageUrl: string): string[] {
  const links = all(html, /<a\s[^>]*?href="([^"]*)"/g)
    .map((match) => decodeEntities(match[1] ?? ""))
    .filter((href) => !/^(?:mailto:|tel:|javascript:)/i.test(href))
    .map((href) => new URL(href, pageUrl))
    .filter((url) => url.origin === origin)
    .map((url) => `${url.origin}${url.pathname}${url.search}`);
  return [...new Set(links)];
}

export function pageFacts(url: string, status: number, html: string, origin: string): PageFacts {
  const scripts = all(html, /<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs);
  const robots = all(html, /<meta name="robots" content="([^"]*)"/g).map((match) => match[1] ?? "");
  return {
    url,
    status,
    title: first(html, /<title>([^<]*)<\/title>/),
    description: first(html, /<meta name="description" content="([^"]*)"/),
    ...headLinks(html),
    metaNoindex: robots.some((value) => value.includes("noindex")),
    h1Count: all(html, /<h1[\s>]/g).length,
    jsonLd: scripts.map((match) => JSON.parse(match[1] ?? "null") as unknown),
    internalLinks: internalLinks(html, origin, url),
  };
}

export interface Crawl {
  /** صفحات HTML بحالة 200 */
  readonly pages: readonly PageFacts[];
  /** كل رابط داخلي لم يُرجع نجاحًا، وأين وُجد */
  readonly broken: readonly string[];
}

/**
 * يزحف على الموقع من نقاط البداية متتبعًا كل رابط داخلي حتى لا يبقى جديد (الموقع عشرات الصفحات).
 * الطلبات بلا تتبع تحويل: رابط داخلي يحوَّل يُعدّ خللًا (الرابط يجب أن يشير إلى عنوانه المعتمد).
 */
export async function crawl(
  request: APIRequestContext,
  origin: string,
  seeds: readonly string[],
): Promise<Crawl> {
  const foundOn = new Map<string, string>(seeds.map((seed) => [seed, "seed"]));
  const queue = [...seeds];
  const pages: PageFacts[] = [];
  const broken: string[] = [];
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    const response = await request.get(url, { maxRedirects: 0 });
    const status = response.status();
    const type = response.headers()["content-type"] ?? "";
    if (status !== HTTP_OK) {
      broken.push(`${url} ← ${String(status)} (في ${foundOn.get(url) ?? "?"})`);
      continue;
    }
    if (!type.includes("text/html")) {
      continue;
    }
    const facts = pageFacts(url, status, await response.text(), origin);
    pages.push(facts);
    for (const link of facts.internalLinks) {
      if (!foundOn.has(link)) {
        foundOn.set(link, url);
        queue.push(link);
      }
    }
  }
  return { pages, broken };
}

/** كل عقدة في رسم JSON-LD (بتداخلها)، لفحص الأنواع والمعرّفات. */
export function jsonLdNodes(value: unknown, found: Record<string, unknown>[] = []) {
  if (Array.isArray(value)) {
    for (const item of value) {
      jsonLdNodes(item, found);
    }
  } else if (typeof value === "object" && value !== null) {
    const node = value as Record<string, unknown>;
    found.push(node);
    for (const item of Object.values(node)) {
      jsonLdNodes(item, found);
    }
  }
  return found;
}

/** نص الفهرس وكل خرائط الأقسام معًا، لفحوص «يحتوي» و«لا يحتوي» على الخرائط كلها. */
export async function allSitemapsXml(request: APIRequestContext): Promise<string> {
  const index = await request.get("/sitemap.xml");
  if (index.status() !== HTTP_OK) {
    throw new Error(`sitemap.xml: ${String(index.status())}`);
  }
  const indexXml = await index.text();
  const parts = [indexXml];
  for (const match of all(indexXml, /<sitemap><loc>([^<]+)<\/loc>/g)) {
    parts.push(await (await request.get(decodeEntities(match[1] ?? ""))).text());
  }
  return parts.join("\n");
}
