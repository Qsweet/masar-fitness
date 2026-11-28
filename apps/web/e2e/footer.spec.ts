import { expect, test } from "@playwright/test";

test.describe("التذييل", () => {
  test("شعارات طرق الدفع الرسمية ظاهرة بأسمائها، والتحويل البنكي باسمه", async ({ page }) => {
    await page.goto("/memberships");
    const payments = page.getByRole("contentinfo").getByRole("list", { name: "طرق الدفع" });
    for (const name of ["مدى", "Apple Pay"]) {
      const logo = payments.getByRole("img", { name, exact: true });
      await logo.scrollIntoViewIfNeeded();
      await expect(logo).toBeVisible();
      // الصورة محمّلة فعلًا لا رابطًا مكسورًا (التحميل كسول، فننتظره بعد التمرير إليها)
      await expect
        .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    await expect(payments).toContainText("تحويل بنكي");
    // التقسيط وSTC Pay لم يُؤكَّدا في بوابة الدفع الجديدة: مطفأة حتى يفعّلها المالك من اللوحة
    for (const name of ["تابي", "تمارا", "STC Pay"]) {
      await expect(payments.getByText(name)).toHaveCount(0);
      await expect(payments.getByRole("img", { name, exact: true })).toHaveCount(0);
    }
  });

  test("أوقات النادي في التذييل من الإعداد نفسه", async ({ page }) => {
    await page.goto("/en/memberships");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("heading", { name: "Club hours" })).toBeVisible();
    await expect(footer.getByRole("heading", { name: "Pool hours" })).toBeVisible();
    await expect(footer.getByRole("img", { name: "mada", exact: true })).toBeVisible();
    await expect(footer).toContainText("4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581");
  });
});
