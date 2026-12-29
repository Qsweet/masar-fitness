import { expect, type BrowserContext, type Page } from "@playwright/test";
import { consentAr } from "../src/i18n/dictionaries/consent-ar";
import { TEXT } from "./admin-support";

export const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

/** كل طلب لغير الخادم المحلي يُسجَّل ويُرد عليه فارغًا: لا شبكة حقيقية. */
export async function recordThirdParty(context: BrowserContext): Promise<string[]> {
  const requests: string[] = [];
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
  });
  return requests;
}

export async function enable(page: Page, provider: "ga4" | "meta", field: string, value: string) {
  await page.goto(`/admin/integrations/${provider}`);
  await page.getByLabel(TEXT.integrations.form.enabled, { exact: true }).check();
  await page.getByLabel(field).fill(value);
  await page.getByRole("button", { name: TEXT.integrations.form.submit }).click();
  await expect(page.getByText(TEXT.notices.tracking_saved)).toBeVisible();
}

export function banner(page: Page) {
  return page.getByTestId("consent-banner");
}

export async function cookieValue(context: BrowserContext, name: string): Promise<string> {
  return (await context.cookies()).find((item) => item.name === name)?.value ?? "";
}

/** زيارات الصفحات التي سُلّمت لوسم جوجل بترتيبها: العنوان المكتوب صراحة، أو `current` للصفحة الحالية. */
export function pageViews(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ((window as { dataLayer?: unknown[] }).dataLayer ?? [])
      .map((entry) => Array.from(entry as ArrayLike<unknown>))
      .filter((entry) => entry[1] === "page_view")
      .map((entry) => (entry[2] as { page_location?: string }).page_location ?? "current"),
  );
}

/** يستبدل `oaiq` ويفرّغ طابور الشيفرة الأساسية مرة واحدة، كما يفعل السكربت الحقيقي. */
export const FAKE_OAIQ_SDK = [
  "(function(){var old=window.oaiq;var got=window.__oaiqReceived=[];",
  "window.oaiq=function(){got.push(Array.prototype.slice.call(arguments));};",
  "var q=(old&&old.q)||[];for(var i=0;i<q.length;i++){got.push(Array.prototype.slice.call(q[i]));}})();",
].join("");

/** يفتح «إعدادات الخصوصية» من التذييل: لا تظهر من نفسها (القرار 216). */
export async function openPrivacySettings(page: Page) {
  await page.getByRole("button", { name: consentAr.settingsLink }).click();
  await expect(banner(page)).toBeVisible();
}

export async function decide(page: Page, choice: "acceptAll" | "rejectAll") {
  await openPrivacySettings(page);
  await banner(page).getByRole("button", { name: consentAr[choice] }).click();
  await expect(banner(page)).toHaveCount(0);
}
