import type { Browser, Page, ViewportSize } from "@playwright/test";

/** قياس LCP وCLS والبايتات من المتصفح نفسه، مشترك بين ملفات `quality-*`. */
const SETTLE_MS = 500;

export interface Vitals {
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
export async function observeVitals(page: Page): Promise<void> {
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

export interface Measured extends Vitals {
  readonly script: number;
  readonly stylesheet: number;
}

/** تحميل واحد للصفحة في سياق جديد (بلا ذاكرة مؤقتة): LCP وCLS والبايتات. */
export async function measure(
  browser: Browser,
  baseURL: string,
  path: string,
  viewport: ViewportSize,
) {
  const context = await browser.newContext({ baseURL, viewport });
  const page = await context.newPage();
  await observeVitals(page);
  const bytes = watchBytes(page, baseURL);
  await page.goto(path, { waitUntil: "networkidle" });
  await page.waitForTimeout(SETTLE_MS);
  const vitals = (await page.evaluate(() => window.__vitals)) as Vitals;
  const totals = await bytes();
  await context.close();
  return { ...vitals, ...totals } satisfies Measured;
}
