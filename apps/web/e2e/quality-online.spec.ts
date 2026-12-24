import { expect, test } from "@playwright/test";
import { ONLINE_PORT_OFFSET } from "./online-env";
import { measure, type Measured } from "./vitals-support";

/**
 * ميزانية الأداء لما لا يخدمه الخادم الأساس (PF-01، PF-04): يلا ستارت والسلة والشراء، من خادم `ONLINE_ENV`
 * الذي يفتحها. الحدود فوق قياس 2026-12-24 بنحو 5%، وLCP حد Google «جيد».
 */
const ATTEMPTS = 3;
const LCP_BUDGET_MS = 2500;
const CLS_BUDGET = 0.001;
const CSS_BUDGET_BYTES = 108_000;
const ONLINE_CSS_BUDGET_BYTES = 218_000;
const JS_BUDGET_BYTES = 620_000;
/** حزمة البوابة كلها في مسار واحد (docs/engineering/PERFORMANCE_REVIEW_2026-12.md). */
const ONLINE_JS_BUDGET_BYTES = 880_000;

const TEMPLATES = [
  ["online", "/online", ONLINE_JS_BUDGET_BYTES, ONLINE_CSS_BUDGET_BYTES],
  ["online-sign-in", "/online/sign-in", ONLINE_JS_BUDGET_BYTES, ONLINE_CSS_BUDGET_BYTES],
  ["cart", "/cart", JS_BUDGET_BYTES, CSS_BUDGET_BYTES],
  ["checkout", "/checkout/one-year", JS_BUDGET_BYTES, CSS_BUDGET_BYTES],
] as const;

for (const [name, path, jsBudget, cssBudget] of TEMPLATES) {
  test(`ميزانية الأداء: ${name}`, async ({ browser, baseURL, viewport }, testInfo) => {
    const url = new URL(baseURL ?? "");
    const origin = `${url.protocol}//${url.hostname}:${String(Number(url.port) + ONLINE_PORT_OFFSET)}`;
    const runs: Measured[] = [];
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const run = await measure(browser, origin, path, viewport ?? { width: 1440, height: 900 });
      runs.push(run);
      expect(run.lcpElement, "لا عنصر LCP مرصود").not.toBe("");
      expect(run.cls, "CLS").toBeLessThanOrEqual(CLS_BUDGET);
      expect(run.script, "JS bytes").toBeLessThanOrEqual(jsBudget);
      expect(run.stylesheet, "CSS bytes").toBeLessThanOrEqual(cssBudget);
      if (run.lcp <= LCP_BUDGET_MS) {
        break;
      }
    }
    testInfo.annotations.push({ type: "vitals", description: JSON.stringify({ name, runs }) });
    expect(Math.min(...runs.map((run) => run.lcp))).toBeLessThanOrEqual(LCP_BUDGET_MS);
  });
}
