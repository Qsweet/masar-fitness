import { expect, test, type Page } from "@playwright/test";
import { crawl, readSitemaps } from "./quality-support";

/**
 * بوابات المتصفح (القرار S8) بالمقاسين 390 و1440 (مشروعا `quality-390` و`quality-1440`): صفر خطأ console
 * (ومنها مخالفات CSP) في كل صفحة عامة، وميزانية أداء مختبرية لكل قالب صفحة: LCP وCLS من المتصفح
 * نفسه (PerformanceObserver)، ومجموع بايتات JavaScript وCSS غير المضغوطة. قياس مختبري على خادم محلي:
 * يحرس من التراجع ولا يغني عن بيانات الميدان (CrUX) بعد النقل.
 */
const LCP_BUDGET_MS = 2500;
/** لا انزياح إطلاقًا: الخطوط ببديل مقيس والصور بأبعادها. الهامش لتقريب الأعداد العائمة فقط. */
const CLS_BUDGET = 0.001;
/**
 * حدّا البايتات فوق قياس هذا الاختبار نفسه في 2026-11-28 بهامش ~5%: الرئيسية 620,068 بايت JS و144,787
 * بايت CSS غير مضغوطة (وCSS هذا يشمل قطعة مشتركة مع اللوحة، انظر القرار S9). تجاوزهما يعني حزمة جديدة
 * تستحق قرارًا.
 */
const JS_BUDGET_BYTES = 650_000;
const CSS_BUDGET_BYTES = 150_000;
const SWEEP_TIMEOUT_MS = 180_000;
const SETTLE_MS = 500;

const TEMPLATES = [
  ["home", "/"],
  ["memberships", "/memberships"],
  ["plan", "/memberships/one-year"],
  ["tool", "/tools/cost-per-visit"],
  ["privacy", "/privacy"],
  ["article", "/blog/training-while-fasting-ramadan-guide"],
  ["home-en", "/en"],
] as const;

interface Vitals {
  readonly lcp: number;
  readonly cls: number;
  readonly lcpElement: string;
}

declare global {
  interface Window {
    __vitals?: { lcp: number; cls: number; lcpElement: string };
  }
}

/** يسجّل LCP وCLS من أول الصفحة (buffered)، كما تعرّفهما web.dev/articles/lcp وcls. */
async function observeVitals(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const vitals = { lcp: 0, cls: 0, lcpElement: "" };
    window.__vitals = vitals;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const paint = entry as PerformanceEntry & { element?: Element | null };
        vitals.lcp = entry.startTime;
        vitals.lcpElement = paint.element?.tagName ?? "";
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) {
          vitals.cls += shift.value;
        }
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

function watchBytes(page: Page, origin: string) {
  const totals = { script: 0, stylesheet: 0 };
  const pending: Promise<void>[] = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (!response.url().startsWith(origin) || (type !== "script" && type !== "stylesheet")) {
      return;
    }
    pending.push(
      response.body().then(
        (body) => {
          totals[type] += body.length;
        },
        () => undefined,
      ),
    );
  });
  return async () => {
    await Promise.all(pending);
    return totals;
  };
}

for (const [name, path] of TEMPLATES) {
  test(`ميزانية الأداء: ${name}`, async ({ page, baseURL }, testInfo) => {
    await observeVitals(page);
    const bytes = watchBytes(page, baseURL ?? "");
    await page.goto(path, { waitUntil: "networkidle" });
    await page.waitForTimeout(SETTLE_MS);
    const vitals = (await page.evaluate(() => window.__vitals)) as Vitals;
    const totals = await bytes();
    testInfo.annotations.push({
      type: "vitals",
      description: JSON.stringify({ name, ...vitals, ...totals }),
    });
    expect(vitals.lcpElement, "لا عنصر LCP مرصود").not.toBe("");
    expect(vitals.lcp, "LCP").toBeLessThanOrEqual(LCP_BUDGET_MS);
    expect(vitals.cls, "CLS").toBeLessThanOrEqual(CLS_BUDGET);
    expect(totals.script, "JS bytes").toBeLessThanOrEqual(JS_BUDGET_BYTES);
    expect(totals.stylesheet, "CSS bytes").toBeLessThanOrEqual(CSS_BUDGET_BYTES);
  });
}

test("صفر خطأ console في كل صفحة عامة", async ({ page, playwright, baseURL }) => {
  test.setTimeout(SWEEP_TIMEOUT_MS);
  const origin = baseURL ?? "";
  const request = await playwright.request.newContext({ baseURL: origin });
  const sitemap = await readSitemaps(request);
  const seeds = [`${origin}/`, ...sitemap.entries.map((entry) => entry.loc)];
  const { pages } = await crawl(request, origin, seeds);
  await request.dispose();
  expect(pages.length).toBeGreaterThanOrEqual(sitemap.entries.length);

  const problems: string[] = [];
  let current = "";
  // مخالفات سياسة أمان المحتوى تظهر كأخطاء في console
  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(`${current}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`${current}: ${error.message}`));
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const { url } of pages) {
    current = url;
    const response = await page.goto(url, { waitUntil: "networkidle" });
    expect(response?.status(), url).toBe(200);
  }
  expect(problems).toEqual([]);
});
