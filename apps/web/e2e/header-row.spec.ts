import { expect, test } from "@playwright/test";
import { THEME_COOKIE } from "../src/config/theme";

/**
 * الترويسة سطر واحد دائمًا: كل عناصرها على خط وسط واحد وداخل الشاشة وبلا قص ولا تراكب، في المظهرين
 * واللغتين، فوق الواجهة وفي صفحة داخلية، وبشريط تمرير حقيقي. يعمل على ثلاثة خوادم: بلا سلة ولا يلا
 * ستارت، وبالسلة (`header-cart`)، وبهما معًا (`header-online`).
 */
test.skip(({ viewport }) => viewport?.width !== 1440, "يغيّر المقاس بنفسه");
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const SCROLLBAR = 15;
const WIDTHS = [1024, 1152, 1280, 1300, 1366, 1440, 1536, 1600, 1920];
/** عناصر سطر واحد قد يختلف خط وسطها ببكسل من التقريب. */
const SAME_LINE = 2;
const VIEWPORT_HEIGHT = 900;

/** ما يخالف السطر الواحد في الترويسة؛ فارغ حين تكون سليمة. */
function headerFaults(header: Element, sameLine: number): string[] {
  const edge = document.documentElement.clientWidth;
  const items = Array.from(header.querySelectorAll("a, button, summary"))
    .filter((item) => item.checkVisibility())
    .map((item) => ({ item, name: item.textContent, box: item.getBoundingClientRect() }))
    .sort((a, b) => a.box.left - b.box.left);
  const middles = items.map(({ box }) => (box.top + box.bottom) / 2);
  const drift = Math.max(...middles) - Math.min(...middles);
  const outside = items.filter(({ box }) => box.left < 0 || box.right > edge + 1);
  const cut = items.filter(
    ({ item }) =>
      getComputedStyle(item).textOverflow === "ellipsis" && item.scrollWidth > item.clientWidth + 1,
  );
  const overlapping = items.filter(
    ({ box }, at) => box.left < (items[at - 1]?.box.right ?? box.left) - 1,
  );
  return [
    ...(drift > sameLine ? [`أكثر من سطر: ${String(drift)}px`] : []),
    ...outside.map(({ name }) => `خارج الشاشة: ${name}`),
    ...cut.map(({ name }) => `مقصوص: ${name}`),
    ...overlapping.map(({ name }) => `فوق ما قبله: ${name}`),
  ];
}

for (const theme of ["light", "dark"]) {
  for (const path of ["/", "/en", "/location", "/en/location"]) {
    test(`الترويسة سطر واحد: ${path} (${theme})`, async ({ page, context, baseURL }, info) => {
      await context.addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL ?? "" }]);
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      const header = page.getByRole("banner");
      await expect(header.locator('a[href$="/cart"]')).toHaveCount(
        info.project.name === "desktop-1440" ? 0 : 1,
      );
      // عرض الصفحة بشريط التمرير (العرض ناقص 15) وبدونه (العرض نفسه)
      for (const width of WIDTHS.flatMap((value) => [value, value + SCROLLBAR])) {
        await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
        expect
          .soft(await page.evaluate(() => document.documentElement.clientWidth))
          .toBe(width - SCROLLBAR);
        expect
          .soft(await header.evaluate(headerFaults, SAME_LINE), `${path} عند ${String(width)}`)
          .toEqual([]);
      }
    });
  }
}
