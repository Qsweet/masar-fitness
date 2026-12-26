import { expect, test, type Page } from "@playwright/test";

/**
 * الظهور عند التمرير (القرار 112) بالحركة مفعّلة (بقية الاختبارات التي تلتقط
 * الصفحة كاملة تطلب تقليل الحركة): المحتوى ظاهر بلا JavaScript، ولا شيء فوق الطيّة يُخفى أو يتأخر،
 * والحالة تتبدل عند التمرير، وتقليل الحركة يُظهر كل شيء فورًا بقيمه النهائية.
 */
const SERVICES = "#services [data-reveal='stagger']";
/** عناصر بحالة «معلّق» (مخفية) يظهر منها شيء داخل الشاشة الآن. */
function pendingInViewport(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll("[data-reveal-state='pending']")).filter((element) => {
        const box = element.getBoundingClientRect();
        return box.top < window.innerHeight && box.bottom > 0;
      }).length,
  );
}

test.describe("بلا JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("كل شيء ظاهر بلا حالة ظهور", async ({ page }) => {
    await page.goto("/");
    expect(await page.locator("[data-reveal]").count()).toBeGreaterThan(5);
    expect(await page.locator("[data-reveal-state]").count()).toBe(0);
    await expect(page.locator(`${SERVICES} > li`).first()).toHaveCSS("opacity", "1");
  });
});

test("تقليل الحركة: لا حالة ولا إخفاء", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.locator("[data-reveal-state]").count()).toBe(0);
  await page.locator("#services").scrollIntoViewIfNeeded();
  await expect(page.locator(`${SERVICES} > li`).first()).toHaveCSS("opacity", "1");
});

test("شريط الأرقام لا يُرسم ما لم يُدخل المالك رقمين على الأقل (المنشور الافتراضي: سنة التأسيس وحدها)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("#stats")).toHaveCount(0);
  await expect(page.locator("[data-countup]")).toHaveCount(0);
});

test("بالحركة: لا شيء في الشاشة مخفي عند التحميل، وما تحتها يظهر مرة عند الوصول إليه", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const services = page.locator(SERVICES);
  await expect(services).toHaveAttribute("data-reveal-state", "pending");
  expect(await pendingInViewport(page)).toBe(0);
  await expect(page.locator("h1")).toHaveCSS("opacity", "1");
  await expect(page.locator(`${SERVICES} > li`).first()).toHaveCSS("opacity", "0");

  await page.locator("#services").scrollIntoViewIfNeeded();
  await expect(services).toHaveAttribute("data-reveal-state", /^(shown|done)$/);
  for (const card of await page.locator(`${SERVICES} > li`).all()) {
    await expect(card).toHaveCSS("opacity", "1");
    await expect(card).toHaveCSS("transform", "none");
  }
  // بعد انتهاء الانتقال يستقر (done)، والعودة إلى أعلى الصفحة لا تعيد الإخفاء
  await expect(services).toHaveAttribute("data-reveal-state", "done");
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await expect(services).toHaveAttribute("data-reveal-state", "done");
});

test("حاوية بطاقات أطول من الشاشة بمرات تظهر أيضًا (العتبة صفر، لا نسبة من مساحتها)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/", { waitUntil: "networkidle" });
  // أطول شبكة بطاقات في الصفحة، ثم شاشة أقصر منها باثنتي عشرة مرة: نسبة 10% من مساحتها لا تُبلغ أبدًا
  const tallest = await page.locator("[data-reveal='stagger']").evaluateAll((grids) => {
    const heights = grids.map((grid) => grid.getBoundingClientRect().height);
    const height = Math.max(...heights);
    return { index: heights.indexOf(height), height };
  });
  await page.setViewportSize({ width: 390, height: Math.floor(tallest.height / 12) });
  await page.reload({ waitUntil: "networkidle" });
  const grid = page.locator("[data-reveal='stagger']").nth(tallest.index);
  await expect(grid).toHaveAttribute("data-reveal-state", "pending");
  const ratio = await grid.evaluate(
    (element) => element.getBoundingClientRect().height / innerHeight,
  );
  expect(ratio).toBeGreaterThan(9);
  await grid.locator(":scope > *").first().scrollIntoViewIfNeeded();
  await expect(grid).toHaveAttribute("data-reveal-state", /^(shown|done)$/);
  await expect(grid.locator(":scope > *").first()).toHaveCSS("opacity", "1");
});

test("بعد الظهور تعود للبطاقة انتقالات تحويمها هي: بلا تأخير التتابع، وبظلّها", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const cards = page.locator("#services [data-reveal='stagger']");
  await cards.scrollIntoViewIfNeeded();
  await expect(cards).toHaveAttribute("data-reveal-state", "done");
  const transitions = await cards.locator(":scope > *").evaluateAll((items) =>
    items.map((item) => {
      const style = getComputedStyle(item);
      return { delay: style.transitionDelay, property: style.transitionProperty };
    }),
  );
  expect(transitions.length).toBeGreaterThan(1);
  for (const transition of transitions) {
    expect(transition.delay.split(", ").every((delay) => delay === "0s")).toBe(true);
    expect(transition.property).toContain("box-shadow");
  }
});
