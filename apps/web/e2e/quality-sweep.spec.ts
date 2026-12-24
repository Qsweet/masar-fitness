import { expect, test } from "@playwright/test";
import { crawl, readSitemaps } from "./quality-support";
import { measure, type Measured } from "./vitals-support";

/**
 * بوابات المتصفح (القرار 109) بالمقاسين 390 و1440 (مشروعا `quality-390` و`quality-1440`): صفر خطأ console
 * (ومنها مخالفات CSP) في كل صفحة عامة، وميزانية أداء مختبرية لكل قالب صفحة: LCP وCLS من المتصفح
 * نفسه (PerformanceObserver)، ومجموع بايتات JavaScript وCSS غير المضغوطة. قياس مختبري على خادم محلي:
 * يحرس من التراجع ولا يغني عن بيانات الميدان (CrUX) بعد النقل.
 */
/**
 * حدّ LCP لكل قالب نحو ضعف قياس 2026-11-28 على خادم محلي (الرئيسية حتى 1416ms، الاشتراكات والباقة حتى
 * 1016ms، صفحات النص تحت 250ms)، فيلتقط تراجعًا حقيقيًا قبل أن يبلغ حد Google «جيد» (2500ms). القياس
 * أفضل ثلاث محاولات: محاولة بطيئة عابرة (خادم بارد، جهاز مشغول) لا تُسقط الاختبار، وتراجع ثابت يُسقطه.
 */
const LCP_ATTEMPTS = 3;
/** لا انزياح إطلاقًا: الخطوط ببديل مقيس والصور بأبعادها. الهامش لتقريب الأعداد العائمة فقط. */
const CLS_BUDGET = 0.001;
/**
 * حدّا البايتات فوق قياس هذا الاختبار نفسه في 2026-12-24 بهامش ~5%: الرئيسية 588,566 بايت JS و102,275 بايت
 * CSS غير مضغوطة. شُدّا من 650,000 و150,000 (قياس 2026-11-28 قبل تقسيم CSS). تجاوزهما يعني حزمة جديدة
 * تستحق قرارًا.
 */
const JS_BUDGET_BYTES = 620_000;
const CSS_BUDGET_BYTES = 108_000;
const SWEEP_TIMEOUT_MS = 180_000;

const HERO_LCP_MS = 2500;
const PHOTO_PAGE_LCP_MS = 2000;
const TEXT_PAGE_LCP_MS = 800;

const TEMPLATES = [
  ["home", "/", HERO_LCP_MS],
  ["memberships", "/memberships", PHOTO_PAGE_LCP_MS],
  ["plan", "/memberships/one-year", PHOTO_PAGE_LCP_MS],
  ["tool", "/tools/cost-per-visit", TEXT_PAGE_LCP_MS],
  ["privacy", "/privacy", TEXT_PAGE_LCP_MS],
  ["article", "/blog/training-while-fasting-ramadan-guide", TEXT_PAGE_LCP_MS],
  ["home-en", "/en", HERO_LCP_MS],
] as const;

for (const [name, path, lcpBudget] of TEMPLATES) {
  test(`ميزانية الأداء: ${name}`, async ({ browser, baseURL, viewport }, testInfo) => {
    const size = viewport ?? { width: 1440, height: 900 };
    const runs: Measured[] = [];
    for (let attempt = 0; attempt < LCP_ATTEMPTS; attempt += 1) {
      const run = await measure(browser, baseURL ?? "", path, size);
      runs.push(run);
      // CLS والبايتات حتمية: تُفحص في كل محاولة، لا في أفضلها
      expect(run.lcpElement, "لا عنصر LCP مرصود").not.toBe("");
      expect(run.cls, "CLS").toBeLessThanOrEqual(CLS_BUDGET);
      expect(run.script, "JS bytes").toBeLessThanOrEqual(JS_BUDGET_BYTES);
      expect(run.stylesheet, "CSS bytes").toBeLessThanOrEqual(CSS_BUDGET_BYTES);
      if (run.lcp <= lcpBudget) {
        break;
      }
    }
    const best = Math.min(...runs.map((run) => run.lcp));
    testInfo.annotations.push({
      type: "vitals",
      description: JSON.stringify({ name, lcp: runs.map((run) => run.lcp), ...runs.at(-1) }),
    });
    expect(best, `LCP (أفضل ${String(runs.length)} محاولات)`).toBeLessThanOrEqual(lcpBudget);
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
