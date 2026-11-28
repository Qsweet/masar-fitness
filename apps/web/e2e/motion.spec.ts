import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * الظهور عند التمرير والعدّ التصاعدي (القراران S11 وS12) بالحركة مفعّلة (بقية الاختبارات التي تلتقط
 * الصفحة كاملة تطلب تقليل الحركة): المحتوى ظاهر بلا JavaScript، ولا شيء فوق الطيّة يُخفى أو يتأخر،
 * والحالة تتبدل عند التمرير، وتقليل الحركة يُظهر كل شيء فورًا بقيمه النهائية.
 */
const GOALS = "#goals [data-reveal='stagger']";
const STATS = "#stats [data-reveal='stagger']";
const FINAL_VALUES = ["2018", "4.5", "1,841", "60"];
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function statNumbers(page: Page): Promise<string[]> {
  return page.locator("#stats dd").evaluateAll((cells) =>
    cells.map((cell) => {
      const number = cell.querySelector("[data-countup]") ?? cell.querySelector("[dir='ltr'] span");
      return number?.getAttribute("aria-label") ?? number?.textContent ?? "";
    }),
  );
}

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

  test("كل شيء ظاهر بلا حالة ظهور، والأرقام بقيمها النهائية في HTML", async ({ page }) => {
    await page.goto("/");
    expect(await page.locator("[data-reveal]").count()).toBeGreaterThan(5);
    expect(await page.locator("[data-reveal-state]").count()).toBe(0);
    await expect(page.locator(`${GOALS} > li`).first()).toHaveCSS("opacity", "1");
    expect(await statNumbers(page)).toEqual(FINAL_VALUES);
  });
});

test("تقليل الحركة: لا حالة ولا إخفاء ولا عدّ، والقيم النهائية فورًا", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await page.locator("[data-reveal-state]").count()).toBe(0);
  await page.locator("#stats").scrollIntoViewIfNeeded();
  await expect(page.locator(`${STATS} > div`).first()).toHaveCSS("opacity", "1");
  expect(await page.locator("#stats [data-counting]").count()).toBe(0);
  expect(await statNumbers(page)).toEqual(FINAL_VALUES);
});

test("بالحركة: لا شيء في الشاشة مخفي عند التحميل، وما تحتها يظهر مرة عند الوصول إليه", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  const goals = page.locator(GOALS);
  await expect(goals).toHaveAttribute("data-reveal-state", "pending");
  expect(await pendingInViewport(page)).toBe(0);
  await expect(page.locator("h1")).toHaveCSS("opacity", "1");
  await expect(page.locator(`${GOALS} > li`).first()).toHaveCSS("opacity", "0");

  await page.locator("#goals").scrollIntoViewIfNeeded();
  await expect(goals).toHaveAttribute("data-reveal-state", /^(shown|done)$/);
  for (const card of await page.locator(`${GOALS} > li`).all()) {
    await expect(card).toHaveCSS("opacity", "1");
    await expect(card).toHaveCSS("transform", "none");
  }
  // بعد انتهاء الانتقال يستقر (done)، والعودة إلى أعلى الصفحة لا تعيد الإخفاء
  await expect(goals).toHaveAttribute("data-reveal-state", "done");
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await expect(goals).toHaveAttribute("data-reveal-state", "done");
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

test("العدّ التصاعدي: يبدأ عند دخول الشريط، والقارئ يسمع النهائي، وينتهي بالنص كما كتبه الخادم", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "networkidle" });
  expect(await statNumbers(page)).toEqual(FINAL_VALUES);
  const reviews = page.locator("#stats [data-countup-to='1841']");
  await page.locator("#stats").scrollIntoViewIfNeeded();
  await expect(reviews).toHaveAttribute("data-counting", "");
  await expect(reviews).toHaveAttribute("aria-label", "1,841");
  await expect(reviews).toHaveAttribute("role", "img");
  await expect(reviews.locator("[data-countup-live]")).toHaveAttribute("aria-hidden", "true");
  // السنة والتقييم ثابتان: لا يُعدّان (لا «2.0» عابرة بجانب أربع نجوم ونصف)
  await expect(page.locator("#stats dd").first()).toContainText("2018");
  expect(await page.locator("#stats [data-countup]").count()).toBe(2);
  await expect(page.locator("#stats dd").nth(1)).toContainText("4.5");
  await expect(reviews).not.toHaveAttribute("data-counting", "");
  await expect(reviews).toHaveText("1,841");
  expect(await reviews.getAttribute("role")).toBeNull();
  expect(await statNumbers(page)).toEqual(FINAL_VALUES);
});

test("شريط الأرقام بلا مخالفات وصول، ونجوم التقييم ببديل نصي", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("img", { name: "4.5 من 5 نجوم" })).toBeVisible();
  const results = await new AxeBuilder({ page }).include("#stats").withTags(WCAG_22_AA).analyze();
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
});
