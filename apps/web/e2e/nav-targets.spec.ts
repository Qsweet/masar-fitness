import { expect, test } from "@playwright/test";
import { openedWhatsapp } from "./whatsapp-support";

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

test("اختبر لياقتك: ستة أسئلة باللمس، ثم نتيجة كاملة قبل طلب الرقم، وبقية الخطة مغلقة", async ({
  page,
}) => {
  await page.goto("/tools/fitness-assessment");
  const check = page.getByTestId("fitness-check");
  const answers = [
    "أبني عضلًا وقوة",
    "ولا يوم",
    "أصل وأحتاج أن ألتقط نفَسي",
    "أكثر من 8",
    "أملّ بسرعة",
    "المساء",
  ];
  for (const answer of answers) {
    await check.getByRole("button", { name: answer, exact: true }).click();
  }
  await expect(check.getByRole("heading", { name: "الملول" })).toBeFocused();
  await expect(check.getByTestId("check-result")).toContainText("34");
  await expect(check.getByTestId("check-gate")).toContainText("مبروك!");
  await expect(check.getByRole("heading", { name: "خطتك لأول 4 أسابيع" })).toBeVisible();
  await expect(check.getByText("الوزن نفسه، وثلاث جولات.")).toHaveCount(0);
  const share = await openedWhatsapp(check.getByRole("link", { name: "تحدَّ صديقك" }));
  expect(share.href).toMatch(/^https:\/\/wa\.me\/\?text=.*34/);
  await check.getByRole("button", { name: "أعد الاختبار" }).click();
  await expect(check.getByText("سؤال 1 من 6")).toBeVisible();
});
