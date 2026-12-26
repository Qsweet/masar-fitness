import { expect, test, type Locator, type Page } from "@playwright/test";
import { CART_COOKIE } from "../src/config/cart";
import { THEME_COOKIE } from "../src/config/theme";
import { ONLINE_PORT_OFFSET } from "./online-env";
import { portalServer } from "./portal-env";

/**
 * الترويسة سطر واحد دائمًا: كل عناصرها على خط وسط واحد وداخل الشاشة وبلا قص ولا تراكب، في المظهرين
 * واللغتين، فوق الواجهة وفي صفحة داخلية، وبشريط تمرير حقيقي، وبخط الموقع وبالخط البديل. يعمل على
 * أربعة خوادم: بلا سلة ولا يلا ستارت، وبالسلة (`header-cart`)، وبهما معًا (`header-online`)، وبيلا ستارت
 * وحدها (خادم البوابة).
 */
test.skip(({ viewport }) => viewport?.width !== 1440, "يغيّر المقاس بنفسه");
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const SCROLLBAR = 15;
/** أضيق عرض للترويسة يظهر عنده الصف بدل القائمة (site-header-fit.module.css): قصير ومتوسط وطويل (الأطول يلزمه متجر مفتوح). */
const SWITCH_POINTS = [1024, 1072, 1216];
const AROUND_SWITCH = SWITCH_POINTS.flatMap((width) => [width - 1, width, width + 1]);
const WIDTHS = [1024, 1152, 1270, 1280, 1300, 1366, 1440, 1536, 1600, 1920, ...AROUND_SWITCH];
/** عناصر سطر واحد قد يختلف خط وسطها ببكسل من التقريب. */
const SAME_LINE = 2;
const ANY_LINES = Number.POSITIVE_INFINITY;
const VIEWPORT_HEIGHT = 900;
const CART_WITH_PLAN = "v1.one-year";
const PATHS = ["/", "/en", "/location", "/en/location"];
/** تباعد النص الذي يحق للزائر فرضه (WCAG 1.4.12). */
const TEXT_SPACING =
  "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important; }";

/** ما يخالف في الترويسة؛ فارغ حين تكون سليمة. `drift`: أقصى فرق مسموح بين خطوط وسط العناصر. */
async function headerFaults(header: Element, drift: number): Promise<string[]> {
  // تقليل الحركة يؤخر المقاس الجديد إطارًا واحدًا (globals.css): القياس بعد استقراره
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const slack = 1;
  const edge = document.documentElement.clientWidth;
  const items = Array.from(header.querySelectorAll("a, button, summary"))
    .filter((item) => item.checkVisibility())
    .map((item) => ({ item, name: item.textContent, box: item.getBoundingClientRect() }));
  const middles = items.map(({ box }) => (box.top + box.bottom) / 2);
  const lines = Math.max(...middles) - Math.min(...middles);

  /** النص نفسه لا العنصر: يكشف القص بعلامة حذف وبدونها، ولا يخدعه لمعان الكبسولة الخارج عنها. */
  function isCut(item: Element): boolean {
    return Array.from(item.querySelectorAll("*:not(.sr-only)"))
      .concat(item)
      .flatMap((parent) => Array.from(parent.childNodes))
      .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() !== "")
      .some((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        const box = item.getBoundingClientRect();
        const style = getComputedStyle(item);
        return (
          text.left < box.left + parseFloat(style.paddingLeft) - slack / 2 ||
          text.right > box.right - parseFloat(style.paddingRight) + slack / 2
        );
      });
  }

  const overlaps = items.filter(({ box }, at) =>
    items
      .slice(0, at)
      .some(
        ({ box: other }) =>
          Math.min(box.right, other.right) - Math.max(box.left, other.left) > slack &&
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) > slack,
      ),
  );
  return [
    ...(lines > drift ? [`أكثر من سطر: ${String(lines)}px`] : []),
    ...items
      .filter(({ box }) => box.left < 0 || box.right > edge + slack)
      .map(({ name }) => `خارج الشاشة: ${name}`),
    ...items.filter(({ item }) => isCut(item)).map(({ name }) => `مقصوص: ${name}`),
    ...overlaps.map(({ name }) => `فوق غيره: ${name}`),
  ];
}

/** يفحص الترويسة بكل عرض بشريط التمرير (العرض ناقص 15) وبدونه (العرض نفسه). */
async function expectSound(page: Page, header: Locator, drift = SAME_LINE): Promise<void> {
  for (const width of WIDTHS.flatMap((value) => [value, value + SCROLLBAR])) {
    await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
    expect
      .soft(await page.evaluate(() => document.documentElement.clientWidth))
      .toBe(width - SCROLLBAR);
    expect.soft(await header.evaluate(headerFaults, drift), `عند ${String(width)}`).toEqual([]);
  }
}

for (const theme of ["light", "dark"]) {
  for (const path of PATHS) {
    for (const fonts of ["خط الموقع", "الخط البديل"]) {
      test(`الترويسة سطر واحد: ${path} (${theme}، ${fonts})`, async ({
        page,
        context,
        baseURL,
      }, info) => {
        const url = baseURL ?? "";
        await context.addCookies([{ name: THEME_COOKIE, value: theme, url }]);
        // رابط السلة يظهر وفيها اشتراك (القرار 175): نملؤها حيث الشراء مفتوح لنقيس أعرض صف
        const withCart = info.project.name !== "desktop-1440";
        if (withCart) {
          await context.addCookies([{ name: CART_COOKIE, value: CART_WITH_PLAN, url }]);
        }
        if (fonts === "الخط البديل") {
          await page.route("**/*.woff2", (route) => route.abort());
        }
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        const header = page.getByRole("banner");
        const cart = header.locator('a[href$="/cart"]');
        await expect(cart).toHaveCount(withCart ? 1 : 0);
        await expectSound(page, header);
      });
    }
  }
}

for (const path of PATHS) {
  test(`تباعد نص يفرضه الزائر لا يقص رابطًا: ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.evaluate(async (css) => {
      await document.fonts.ready;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [sheet];
    }, TEXT_SPACING);
    // الصف الأعرض من المحسوب ينزل إلى سطر ثانٍ، فالشرط هنا القص والتراكب والخروج من الشاشة
    await expectSound(page, page.getByRole("banner"), ANY_LINES);
  });

  // يلا ستارت بلا سلة: الشراء مغلق ويلا ستارت مفتوحة على خادم البوابة، فلا تُزال السلة من الصفحة باليد
  test(`الترويسة سطر واحد بلا سلة: ${path}`, async ({ page, baseURL }, info) => {
    test.skip(info.project.name !== "header-online", "خادم البوابة واحد لكل المشاريع");
    const basePort = Number(new URL(baseURL ?? "").port) - ONLINE_PORT_OFFSET;
    const [, clubUrl] = portalServer(basePort);
    await page.goto(new URL(path, clubUrl).href);
    await page.evaluate(() => document.fonts.ready);
    const header = page.getByRole("banner");
    const cart = header.locator('a[href$="/cart"]');
    await expect(header.getByRole("link", { name: /يلا ستارت|Yalla Start/ })).toBeVisible();
    await expect(cart).toHaveCount(0);
    await expectSound(page, header);
    await expect(cart).toHaveCount(0);
  });
}
