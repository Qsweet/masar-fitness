import { expect, test } from "@playwright/test";

test.describe("التذييل", () => {
  test("شعارات طرق الدفع الرسمية ظاهرة بأسمائها، والتحويل البنكي باسمه", async ({ page }) => {
    await page.goto("/memberships");
    const payments = page.getByRole("contentinfo").getByRole("list", { name: "طرق الدفع" });
    // الشعار رسم مخفي عن قارئ الشاشة، واسمه نص في العنصر نفسه
    for (const name of ["مدى", "Apple Pay"]) {
      const item = payments
        .getByRole("listitem")
        .filter({ has: page.getByText(name, { exact: true }) });
      await expect(item).toHaveCount(1);
      const logo = item.locator("img, svg").first();
      await logo.scrollIntoViewIfNeeded();
      await expect(logo).toBeVisible();
    }
    // صورة مدى محمّلة فعلًا لا رابطًا مكسورًا (التحميل كسول، فننتظره بعد التمرير إليها)
    await expect
      .poll(() =>
        payments
          .locator("img")
          .first()
          .evaluate((img: HTMLImageElement) => img.naturalWidth),
      )
      .toBeGreaterThan(0);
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
    const mada = footer
      .getByRole("listitem")
      .filter({ has: page.getByText("mada", { exact: true }) });
    await expect(mada.locator("img")).toBeVisible();
    await expect(footer).toContainText("4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581");
  });
});
