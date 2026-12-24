import { expect, type Page } from "@playwright/test";
import { main } from "./portal-checks";

/** شاشة التمرين الجاري في اختبارات البوابة. */
export async function startWorkout(page: Page): Promise<void> {
  await page.goto("/online/workout");
  await page.getByRole("button", { name: "ابدأ تمرين اليوم الآن" }).click();
  await expect(page.getByRole("button", { name: "حفظ الجولة 1 وبدء الراحة" })).toBeVisible();
}

export const setRow = (page: Page, set: number) =>
  main(page)
    .getByRole("listitem")
    .filter({ hasText: `جولة ${String(set)}` })
    .filter({ hasText: "RPE" });
