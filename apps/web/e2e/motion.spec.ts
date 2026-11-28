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
  await expect(goals).toHaveAttribute("data-reveal-state", "shown");
  for (const card of await page.locator(`${GOALS} > li`).all()) {
    await expect(card).toHaveCSS("opacity", "1");
    await expect(card).toHaveCSS("transform", "none");
  }
  // مرة واحدة: العودة إلى أعلى الصفحة ثم النزول لا تعيد الإخفاء
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await expect(goals).toHaveAttribute("data-reveal-state", "shown");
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
  // السنة ثابتة: لا تُعدّ من الصفر
  await expect(page.locator("#stats dd").first()).toContainText("2018");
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
