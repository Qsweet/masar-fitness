import { expect, test } from "@playwright/test";

/**
 * الترويسة على الحاسوب: لا عنصر منها خارج الشاشة باللغتين، وكل رابط تنقل موجود: في الصف حيث يتسع، وإلا
 * في القائمة. يعمل على الخادم الأساس ويلا ستارت مغلقة، وعلى خادمها وهي مفتوحة (`header-online`).
 */
test.skip(({ viewport }) => viewport?.width !== 1440, "يغيّر المقاس بنفسه");

const WIDTHS = [1024, 1152, 1280, 1366, 1440, 1536, 1920];
/** عرض لا يخفي الصف عنده لغة ولا رابط يلا ستارت: التنقل فيه في الصف دائمًا. */
const ALWAYS_INLINE = 1280;
const ONLINE_LINK = 'a[href="/online"]';
/** التجربة المجانية في القائمة وحدها: الصف مقيس بعرضه. */
const TRIAL_LINK = 'a[href$="/trial"]';

for (const path of ["/", "/en"]) {
  test(`لا شيء من الترويسة يخرج من الشاشة: ${path}`, async ({ page }, info) => {
    const online = info.project.name === "header-online";
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const header = page.getByRole("banner");
      const outside = await header.evaluate(
        (node, edge) =>
          Array.from(node.querySelectorAll("a, button, summary"))
            .filter((item) => item.checkVisibility())
            .map((item) => ({ text: item.textContent, box: item.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 0 && (box.left < 0 || box.right > edge))
            .map(({ text, box }) => `${text} ${String(box.left)}–${String(box.right)}`),
        width,
      );
      expect(outside, `${path} عند ${String(width)}`).toEqual([]);
      const [row, services, menu] = [
        header.locator("nav").first(),
        header.locator("details").first(),
        header.locator("details").last(),
      ];
      if (width >= ALWAYS_INLINE) {
        await expect(row).toBeVisible();
      }
      const inMenu = !(await row.isVisible());
      // «الخدمات» قائمة منسدلة في الصف، وصفحاتها الثلاث مباشرة في القائمة
      await (inMenu ? menu : services).locator("summary").click();
      const nav = header.locator("nav").filter({ visible: true });
      await expect(nav).toHaveCount(1);
      await expect(nav.locator(ONLINE_LINK)).toHaveCount(online ? 1 : 0);
      await expect(nav.locator(TRIAL_LINK)).toHaveCount(inMenu ? 1 : 0);
      // بلا رابط المتجر: قاعدة الاختبار بلا عرض شريك مفعّل، فالمتجر مغلق ورابطه غائب
      await expect(nav.getByRole("link")).toHaveCount((online ? 7 : 6) + (inMenu ? 1 : 0));
      await expect(nav.locator('a[href*="/programs/"]')).toHaveCount(3);
      if (!inMenu) {
        await page.keyboard.press("Escape");
        await expect(services).not.toHaveAttribute("open");
        await expect(services.locator("summary")).toBeFocused();
        await services.locator("summary").click();
        await page.locator("h1").click();
        await expect(services).not.toHaveAttribute("open");
      }
    }
  });
}
