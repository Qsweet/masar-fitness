import { expect, test, type Page } from "@playwright/test";
import { choose } from "./plan-picker-support";

/**
 * الشريط الثابت على الهاتف والتركيز تحته. شبكة الاشتراكات (القرار 137) بلا شريط «ملخص الاشتراك»: كل
 * بطاقة بزر شرائها، فالشريط الثابت الباقي شريط فعل صفحة الاشتراك الواحد. البيانات من بذرة المعاينة.
 */
const ANNUAL = { slug: "one-year", price: "1,499" };
const SUMMARY_BAR = /ملخص الاشتراك|Membership summary/;

/** أسفل قسم الاشتراكات عند أسفل الشاشة: حيث كان شريط الملخص يظهر في التصميم السابق. */
async function scrollPastPlans(page: Page): Promise<void> {
  await page.locator("#plans").evaluate((section) => {
    window.scrollBy(0, section.getBoundingClientRect().bottom - window.innerHeight + 200);
  });
}

test.describe("قسم الاشتراكات بلا شريط شراء ثابت", () => {
  test("لا شريط ملخص يغطي الشبكة، وزر كل بطاقة يبقى قابلًا للنقر فوق شريط التبويب", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const path of ["/", "/memberships", "/en/memberships"]) {
      await page.goto(path);
      await scrollPastPlans(page);
      await expect(page.getByRole("complementary", { name: SUMMARY_BAR }), path).toHaveCount(0);
      await expect(page.locator("#plans [data-sticky-bar], main [data-sticky-bar]")).toHaveCount(0);
      // كل زر شراء هو العنصر الأعلى عند مركزه بعد التمرير إليه: لا شريط ثابت يحجبه
      const controls = page.locator("#plans article[data-plan]");
      const count = await controls.count();
      expect(count).toBeGreaterThan(0);
      for (let index = 0; index < count; index++) {
        await choose(page, (await controls.nth(index).getAttribute("data-plan")) ?? "");
        const control = controls.nth(index).locator("a, button").first();
        await control.scrollIntoViewIfNeeded();
        const onTop = await control.evaluate((node) => {
          const box = node.getBoundingClientRect();
          const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
          return top !== null && node.contains(top);
        });
        expect(onTop, `${path} #${String(index)}`).toBe(true);
      }
    }
  });
});

test.describe("التركيز بلوحة المفاتيح", () => {
  test("شريط الشراء وشريط التبويب الثابتان لا يحجبان العنصر المركَّز عليه", async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) >= 1024, "الشريط الثابت خاص بالجوال");
    // التمرير الناعم غير متزامن؛ مع تقليل الحركة يصير فوريًا فيُقاس الموضع النهائي
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/memberships/${ANNUAL.slug}`);
    const steps = 40;
    let checked = 0;
    for (let step = 0; step < steps; step++) {
      await page.keyboard.press("Tab");
      const state = await page.evaluate(() => {
        const focused = document.activeElement;
        // الشريطان الثابتان أسفل الهاتف: شريط فعل الصفحة وشريط التبويب
        const bars = [
          document.querySelector("[data-sticky-bar]:not([hidden])"),
          document.querySelector('nav[aria-label="التنقل السريع"]'),
        ].filter((bar): bar is Element => bar !== null && bar.getBoundingClientRect().height > 0);
        // بعد آخر عنصر يخرج التركيز من الصفحة ويصير جسمها هو العنصر النشط: ليس عنصرًا محجوبًا
        if (
          focused === null ||
          focused === document.body ||
          bars.length === 0 ||
          bars.some((bar) => bar.contains(focused))
        ) {
          return "skipped";
        }
        const top = Math.min(...bars.map((bar) => bar.getBoundingClientRect().top));
        return focused.getBoundingClientRect().bottom > top + 1 ? "covered" : "clear";
      });
      expect(state, `العنصر رقم ${String(step + 1)} في ترتيب التنقل محجوب تحت الشريط`).not.toBe(
        "covered",
      );
      checked += state === "clear" ? 1 : 0;
    }
    // الاختبار لا ينجح فارغًا: عناصر فُحصت فعلًا والشريط ظاهر
    expect(checked).toBeGreaterThan(0);
  });
});
