import { expect, test, type Page } from "@playwright/test";
import { THEME_COOKIE } from "../src/config/theme";
import { paintedContrast } from "./contrast-support";

/** المظهر النهاري في الموقع العام: يبقى بعد إعادة التحميل، وتُقرأ الترويسة فوق الواجهة الداكنة. */
const AA_TEXT = 4.5;
/** أول الصفحة، ثم أثناء تعتيم الترويسة، ثم فوق الأقسام الفاتحة. */
const SCROLLS = [0, 60, 1500];
const HYDRATION = /hydrat|Minified React error #4(?:18|23|25)/i;

/** بالزر لا بالكوكي: القياس هنا لا يعتمد على قراءة الخادم لها (لها اختبارها). */
async function switchToLight(page: Page): Promise<void> {
  await page.getByRole("button", { name: /الوضع النهاري|day mode/i }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.mouse.move(0, 0);
}

test("الخادم يرسم المظهر من الكوكي: نهاري لمن اختاره، وداكن لغيره", async ({ request }) => {
  const html = async (cookie: string) => (await request.get("/", { headers: { cookie } })).text();
  expect(await html(`${THEME_COOKIE}=light`)).toMatch(/<html[^>]*data-theme="light"/);
  expect(await html(`${THEME_COOKIE}=dark`)).toMatch(/<html[^>]*data-theme="dark"/);
  expect(await html(`${THEME_COOKIE}=other`)).toMatch(/<html[^>]*data-theme="dark"/);
});

test("اختيار النهاري يبقى بعد إعادة التحميل، والزر يعرض الفعل المقابل بلا اختلاف ترطيب", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(message.text());
    }
  });
  page.on("pageerror", (error) => errors.push(error.message));
  const html = page.locator("html");
  await page.goto("/");
  await page.getByRole("button", { name: "التبديل إلى الوضع النهاري" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.reload({ waitUntil: "networkidle" });
  await expect(html).toHaveAttribute("data-theme", "light");
  const toDark = page.getByRole("button", { name: "التبديل إلى الوضع الليلي" });
  await expect(toDark).toHaveAttribute("aria-pressed", "true");
  await toDark.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.reload({ waitUntil: "networkidle" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(errors.filter((text) => HYDRATION.test(text))).toEqual([]);
});

for (const path of ["/", "/en"]) {
  test(`نص الترويسة مقروء فوق الواجهة في الوضع النهاري: ${path}`, async ({ page }) => {
    await page.goto(path, { waitUntil: "networkidle" });
    await switchToLight(page);
    const header = page.getByRole("banner");
    const texts = header.locator("a:not(:has(img))").filter({ visible: true });
    for (const top of SCROLLS) {
      await page.evaluate((y) => {
        window.scrollTo({ top: y, behavior: "instant" });
      }, top);
      for (const link of await texts.all()) {
        const label = (await link.textContent()) ?? "";
        const contrast = await paintedContrast(page, link);
        expect(contrast, `${label} عند ${String(top)}`).toBeGreaterThanOrEqual(AA_TEXT);
      }
    }
  });
}

test("عنوانا جدولي الأوقات مقروءان على الأصفر في الوضع النهاري", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en", { waitUntil: "networkidle" });
  await switchToLight(page);
  const captions = page.locator("#hours caption");
  await expect(captions).toHaveCount(2);
  for (const caption of await captions.all()) {
    await caption.scrollIntoViewIfNeeded();
    expect(await paintedContrast(page, caption)).toBeGreaterThanOrEqual(AA_TEXT);
  }
});
