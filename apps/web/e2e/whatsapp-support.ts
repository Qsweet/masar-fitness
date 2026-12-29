import { expect, type Locator } from "@playwright/test";

/** يضغط زر واتساب ويرجع الرابط الذي يفتحه. الرابط في الصفحة نفسها بلا نص، فلا تقرؤه وسوم القياس (القرار 216). */
export async function openedWhatsapp(link: Locator): Promise<URL> {
  const shown = new URL((await link.getAttribute("href")) ?? "");
  expect(shown.searchParams.get("text") ?? "").toBe("");
  const page = link.page();
  await page.evaluate(() => {
    window.open = (url) => {
      document.documentElement.dataset.openedUrl = String(url);
      return null;
    };
  });
  await link.click();
  const opened = await page.evaluate(() => document.documentElement.dataset.openedUrl ?? "");
  return new URL(opened);
}
