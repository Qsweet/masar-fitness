import { expect, test } from "@playwright/test";

/**
 * روابط التنقل تصل إلى وجهة موجودة، ولوحة التقييم لا تعرض نتيجة قبل أن يحسبها الزائر. قاعدة الاختبار
 * بلا عرض شريك مفعّل: المتجر مغلق، فلا رابط إليه وعنوانه يبقى يعمل.
 */
const HEADER_JOIN = /^(?:اشترك الآن|Join now)$/;

for (const prefix of ["", "/en"]) {
  test(`صفحة الحساب (${prefix || "/ar"}): زر «اشترك» إلى صفحة الاشتراكات لا إلى قسم غائب`, async ({
    page,
  }) => {
    await page.goto(`${prefix}/account`);
    await expect(page.locator("#plans")).toHaveCount(0);
    await expect(page.locator('a[href="#plans"]')).toHaveCount(0);
    // على الهاتف الزر مخفي بالتنسيق (شريط التبويب مكانه): يُقرأ من الصفحة لا من شجرة الوصول
    const join = page.locator("header a", { hasText: HEADER_JOIN });
    await expect(join).toHaveCount(1);
    await expect(join).toHaveAttribute("href", `${prefix}/memberships`);
  });

  test(`المتجر بلا عرض مفعّل (${prefix || "/ar"}): لا رابط في التنقل، والعنوان يعمل`, async ({
    page,
  }) => {
    await page.goto(`${prefix}/`);
    await expect(page.locator(`a[href="${prefix}/store"]`)).toHaveCount(0);
    const response = await page.goto(`${prefix}/store`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}

test("لوحة التقييم: بلا نتيجة حتى يضغط الزائر «احسب»، ثم تظهر بلا إزاحة للتخطيط", async ({
  page,
}) => {
  await page.goto("/tools/fitness-assessment");
  const section = page.locator("#masar-fit-ai");
  await expect(section.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(section.getByRole("link", { name: "اكتشف الباقات المناسبة" })).toHaveAttribute(
    "href",
    "/memberships",
  );
  await section.scrollIntoViewIfNeeded();
  const visual = section.locator("[data-result]");
  await expect(visual).toHaveAttribute("data-result", "empty");
  await expect(visual.locator("strong")).toHaveText(["—", "—", "—"]);
  await expect(visual).not.toContainText("%");
  const before = await visual.boundingBox();

  await section.getByRole("button", { name: "احسب نتيجتي" }).click();
  await expect(visual).toHaveAttribute("data-result", "ready");
  await expect(visual.locator("strong").first()).toHaveText(/^\d+%$/);
  const after = await visual.boundingBox();
  expect(after?.height).toBe(before?.height);
  expect(after?.width).toBe(before?.width);
});
