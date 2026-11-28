import { expect, test } from "@playwright/test";
import { INDEXABLE_ENV } from "./indexable-env";
import { readSitemaps } from "./quality-support";

/**
 * خادم بالفهرسة مفتوحة (القرارات 104–107): البناء نفسه كما سيعمل على النطاق الرسمي، على عنوان الجهاز.
 * يثبت ما لا يظهر على المعاينة: لا ترويسة noindex، وسياسة الزواحف المسموحة، وملف مفتاح IndexNow،
 * ووسوم التحقق في الرئيسية وحدها، وأن كل رابط في الخريطة قابل للفهرسة فعلًا. بقية الخوادم (المعاينة)
 * تثبت العكس في `quality-seo.spec.ts` و`public-text.spec.ts`.
 */
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "OAI-AdsBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
  "CCBot",
];

test("robots.txt: الجميع مسموح، وكل زاحف ذكاء اصطناعي مسمّى، والخريطة معلنة", async ({
  request,
  baseURL,
}) => {
  const text = await (await request.get("/robots.txt")).text();
  const groups = text.trim().split(/\n\n/);
  expect(groups[0]).toBe("User-Agent: *\nAllow: /\nDisallow: /api/");
  expect(groups[1]).toBe(
    [...AI_CRAWLERS.map((agent) => `User-Agent: ${agent}`), "Allow: /", "Disallow: /api/"].join(
      "\n",
    ),
  );
  expect(groups[2]).toBe(`Sitemap: ${baseURL ?? ""}/sitemap.xml`);
  expect(text).not.toMatch(/^Disallow: \/$/m);
});

test("كل زاحف مسمّى يصل إلى الرئيسية وصفحة باقة: 200 ونص الصفحة في HTML الخام", async ({
  playwright,
  baseURL,
}) => {
  for (const agent of AI_CRAWLERS) {
    const context = await playwright.request.newContext({
      baseURL: baseURL ?? "",
      userAgent: `Mozilla/5.0 (compatible; ${agent}/1.0)`,
    });
    for (const path of ["/", "/memberships/one-year"]) {
      const response = await context.get(path);
      expect(response.status(), `${agent} ${path}`).toBe(200);
      expect(response.headers()["x-robots-tag"], `${agent} ${path}`).toBeUndefined();
      expect(await response.text(), `${agent} ${path}`).toContain("<h1");
    }
    await context.dispose();
  }
});

test("الخريطة: كل رابط 200 بلا noindex في الترويسة ولا في الصفحة", async ({ request }) => {
  const { entries } = await readSitemaps(request);
  expect(entries.length).toBeGreaterThan(0);
  for (const entry of entries) {
    const response = await request.get(entry.loc, { maxRedirects: 0 });
    expect(response.status(), entry.loc).toBe(200);
    expect(response.headers()["x-robots-tag"], entry.loc).toBeUndefined();
    expect(await response.text(), entry.loc).not.toMatch(
      /<meta name="robots" content="[^"]*noindex/,
    );
  }
});

test("ملف مفتاح IndexNow في الجذر: نص عادي فيه المفتاح وحده، وأي اسم آخر 404", async ({
  request,
}) => {
  const key = INDEXABLE_ENV.INDEXNOW_KEY;
  const response = await request.get(`/${key}.txt`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("text/plain; charset=utf-8");
  expect(await response.text()).toBe(key);
  expect((await request.get(`/${key}x.txt`)).status()).toBe(404);
  expect((await request.get(`/en/${key}.txt`)).status()).toBe(404);
});

test("وسوم التحقق في الرئيسية وحدها", async ({ request }) => {
  const home = await (await request.get("/")).text();
  expect(home).toContain(
    `<meta name="google-site-verification" content="${INDEXABLE_ENV.GOOGLE_SITE_VERIFICATION}"/>`,
  );
  expect(home).toContain(
    `<meta name="msvalidate.01" content="${INDEXABLE_ENV.BING_SITE_VERIFICATION}"/>`,
  );
  const inner = await (await request.get("/memberships")).text();
  expect(inner).not.toContain("site-verification");
  expect(inner).not.toContain("msvalidate.01");
});
