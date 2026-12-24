import { expect, test } from "@playwright/test";

test.describe("التذييل", () => {
  test("شارات طرق الدفع ظاهرة بأسمائها، والتحويل البنكي باسمه", async ({ page }) => {
    await page.goto("/memberships");
    const payments = page.getByRole("contentinfo").getByRole("list", { name: "طرق الدفع" });
    // الشارات متجهة مرسومة في الصفحة (لا صور تُحمَّل)، واسم كل طريقة نص يقرؤه قارئ الشاشة
    for (const name of ["مدى", "Apple Pay"]) {
      const mark = payments.getByRole("listitem").filter({ hasText: name });
      await mark.scrollIntoViewIfNeeded();
      await expect(mark).toBeVisible();
      await expect(mark.locator("svg").first()).toBeVisible();
    }
    await expect(payments).toContainText("تحويل بنكي");
    // التقسيط وSTC Pay لم يُؤكَّدا في بوابة الدفع الجديدة: مطفأة حتى يفعّلها المالك من اللوحة
    for (const name of ["تابي", "تمارا", "STC Pay"]) {
      await expect(payments.getByText(name)).toHaveCount(0);
    }
  });

  test("أوقات النادي في التذييل من الإعداد نفسه", async ({ page }) => {
    await page.goto("/en/memberships");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("heading", { name: "Club hours" })).toBeVisible();
    await expect(footer.getByRole("heading", { name: "Pool hours" })).toBeVisible();
    const payments = footer.getByRole("list", { name: "Payment methods" });
    await expect(payments.getByRole("listitem").filter({ hasText: "mada" })).toBeVisible();
    await expect(footer).toContainText("4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581");
  });
});
