import { expect, test } from "@playwright/test";

/**
 * التحميل المسبق لخط النص (القرار S10، يحل محل 94-1): الموقع العام يحمّل مسبقًا الوزنين 400 و600 من
 * IBM Plex Sans Arabic وحدهما (ما يُرسم به نص فوق الطيّة)، لا 500. واللوحة لا تحمّل أي وزن منه مسبقًا:
 * يُنزَّل فيها حين يُرسم به نص.
 */
const PLEX_PRELOAD = /<link rel="preload" href="([^"]*ibm-plex[^"]*)" as="font"/g;

function preloadedWeights(html: string): string[] {
  return Array.from(
    html.matchAll(PLEX_PRELOAD),
    (match) => /-(\d{3})-normal/.exec(match[1] ?? "")?.[1] ?? "?",
  ).sort();
}

test("الرئيسية العامة: تحميل مسبق للوزنين 400 و600 فقط، والملفان يُستعملان", async ({ page }) => {
  const response = await page.request.get("/");
  expect(response.status()).toBe(200);
  expect(preloadedWeights(await response.text())).toEqual(["400", "600"]);
  const fonts: string[] = [];
  const unused: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "font") {
      fonts.push(request.url());
    }
  });
  page.on("console", (message) => {
    if (message.text().includes("preloaded using link preload but not used")) {
      unused.push(message.text());
    }
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(fonts.filter((url) => /ibm-plex.*-(400|600)-normal/.test(url))).toHaveLength(2);
  expect(unused).toEqual([]);
});

test("اللوحة: لا تحميل مسبق لخط النص", async ({ request }) => {
  const response = await request.get("/admin/login");
  expect(response.status()).toBe(200);
  expect(response.headers().link ?? "").not.toMatch(/ibm-plex/i);
  expect(preloadedWeights(await response.text())).toEqual([]);
});
