import { expect, type BrowserContext, type Page } from "@playwright/test";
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
