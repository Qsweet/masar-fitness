import { expect, test } from "@playwright/test";

/**
 * تمركز شبكات الرئيسية وعدم خروجها من الحاوية (القراران 111 و113) بعروض سطح المكتب الشائعة والهاتف:
 * بطاقات الأوقات وبطاقات البرامج داخل حاويتها، بهامشين متساويين، وبلا تمرير أفقي.
 * يغيّر المقاس بنفسه فيعمل في مشروع `desktop-1440` وحده.
 */
test.skip(({ viewport }) => viewport?.width !== 1440, "يغيّر المقاس بنفسه");

const WIDTHS = [390, 1366, 1440, 1536, 1920];
const HEIGHT = 900;
/** شريط الأرقام لا يُرسم بالمنشور الافتراضي؛ تمركزه وإعداداته مُدخلة في site-settings.spec.ts */
const SECTIONS = ["services", "hours"];
/** تقريب البكسل الكسري عند التمركز. */
const TOLERANCE_PX = 1;

for (const prefix of ["", "/en"]) {
  test(`الشبكات متمركزة داخل الحاوية بكل العروض: ${prefix === "" ? "ar" : "en"}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: HEIGHT });
      await page.goto(prefix === "" ? "/" : prefix, { waitUntil: "networkidle" });
      const report = await page.evaluate((ids) => {
        const root = document.documentElement;
        return {
          overflow: root.scrollWidth - root.clientWidth,
          sections: ids.map((id) => {
            const section = document.getElementById(id);
            const container = section?.querySelector(".container");
            if (section === null || container === null || container === undefined) {
              return { id, missing: true, start: 0, end: 0, outside: 0 };
            }
            const style = getComputedStyle(container);
            const box = container.getBoundingClientRect();
            const left = box.left + Number.parseFloat(style.paddingLeft);
            const right = box.right - Number.parseFloat(style.paddingRight);
            const items = Array.from(
              section.querySelectorAll("li, form, dl > div, table"),
              (item) => item.getBoundingClientRect(),
            ).filter((item) => item.width > 0);
            const minLeft = Math.min(...items.map((item) => item.left));
            const maxRight = Math.max(...items.map((item) => item.right));
            return {
              id,
              missing: false,
              start: minLeft - left,
              end: right - maxRight,
              outside: Math.max(left - minLeft, maxRight - right, 0),
            };
          }),
        };
      }, SECTIONS);
      expect(report.overflow, `تمرير أفقي عند ${String(width)}`).toBeLessThanOrEqual(0);
      for (const section of report.sections) {
        const where = `${section.id} عند ${String(width)}`;
        expect(section.missing, where).toBe(false);
        expect(section.outside, `${where}: خارج الحاوية`).toBeLessThanOrEqual(TOLERANCE_PX);
        expect(Math.abs(section.start - section.end), `${where}: غير متمركز`).toBeLessThanOrEqual(
          TOLERANCE_PX,
        );
      }
    }
  });
}
