import { expect, type Page } from "@playwright/test";
import { setTheme } from "./admin-support";

/**
 * عدّة لقطات اللوحة للمراجعة البصرية: أربعة مقاسات ومظهران، مع فحص أن لا تمرير أفقي ولا خطأ console
 * (ومنه مخالفات CSP). تُحفظ في apps/web/screens/admin (خارج git).
 */
export const SHOTS_DIR = "screens/admin";
const PHONE = 390;
const TABLET = 768;
export const SHOT_DESKTOP = 1440;
const WIDE = 1920;
export const SHOT_WIDTHS = [PHONE, TABLET, SHOT_DESKTOP, WIDE] as const;
export const SHOT_THEMES = ["dark", "light"] as const;
export const SHOT_HEIGHT = 900;

export function watchProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(error.message));
  return problems;
}

/**
 * تغيير المقاس ينقل الشريط الجانبي بين الدرج والعمود الثابت بحركة؛ اللقطة قبل نهايتها تلتقطه غائبًا.
 * تُنتظر الحركات المنتهية وحدها: المتكررة بلا نهاية، والمربوطة بالتمرير، والمتوقفة لا تنتهي فلا تُنتظر.
 */
export async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const running = () =>
      document.getAnimations().filter(
        (animation) =>
          animation.effect?.getTiming().iterations !== Infinity &&
          // ما يسير مع الزمن وحده: الحركة المربوطة بالتمرير (ترويسة الموقع العام) والمتوقفة لا تنتهيان
          animation.timeline === document.timeline &&
          animation.playState === "running",
      );
    // حركة تنتهي فتبدأ أخرى (ظهور متتابع): يُعاد النظر حتى لا يبقى ما يتحرك
    for (let batch = running(); batch.length > 0; batch = running()) {
      await Promise.all(batch.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
}

/**
 * بعد تحويل النموذج تعود الصفحة إلى أعلاها بتمرير ناعم. axe يقيس مواضع الأهداف (target-size)، فإن قاس
 * والتمرير جارٍ اختلفت المواضع بين قراءتين وأبلغ عن تقارب لا وجود له. يُنتظر ثبات الموضع قراءتين.
 */
export async function settleScroll(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const STILL_FRAMES = 6;
        // حد أعلى (نحو 5 ثوانٍ): صفحة لا يستقر تمريرها لا تعلّق الاختبار حتى مهلته بلا سبب ظاهر
        const MAX_FRAMES = 300;
        let last = window.scrollY;
        let still = 0;
        let frames = 0;
        const tick = () => {
          still = window.scrollY === last ? still + 1 : 0;
          last = window.scrollY;
          frames += 1;
          if (still >= STILL_FRAMES || frames >= MAX_FRAMES) {
            resolve();
          } else {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      }),
  );
}

export async function shot(page: Page, name: string): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  await settleAnimations(page);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `تمرير أفقي في ${name} عند ${String(width)}`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS_DIR}/${name}-${String(width)}.png`, fullPage: true });
}

/** الصفحة الحالية بالمظهرين والمقاسات الأربعة. `prepare` يعيد الحالة بعد تبديل المظهر. */
export async function shootAll(
  page: Page,
  name: string,
  prepare?: () => Promise<void>,
): Promise<void> {
  for (const theme of SHOT_THEMES) {
    await setTheme(page, theme);
    await page.reload();
    await prepare?.();
    for (const width of SHOT_WIDTHS) {
      await page.setViewportSize({ width, height: SHOT_HEIGHT });
      await shot(page, `${name}-${theme}`);
    }
  }
  await setTheme(page, "dark");
  await page.setViewportSize({ width: SHOT_DESKTOP, height: SHOT_HEIGHT });
  await page.reload();
  await prepare?.();
}

/**
 * حالة لا تصمد لإعادة التحميل (خطوة تأكيد، رقم مكشوف): تُلتقط كما هي بالمقاسات الأربعة في المظهر
 * الحالي، والمستدعي يعيد بناءها للمظهر الآخر.
 */
export async function shootHere(page: Page, name: string, theme: string): Promise<void> {
  // رد النموذج ينقل التركيز فيتمرر المتصفح إليه؛ اللقطة الكاملة تبدأ من أعلى الصفحة
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  for (const width of SHOT_WIDTHS) {
    await page.setViewportSize({ width, height: SHOT_HEIGHT });
    await shot(page, `${name}-${theme}`);
  }
  await page.setViewportSize({ width: SHOT_DESKTOP, height: SHOT_HEIGHT });
}
