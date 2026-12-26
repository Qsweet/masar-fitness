import { expect, test } from "@playwright/test";

/**
 * سطر تقييم Google (القرار 165) بلا إعداد منشور: لا يظهر شيء. لا رقم مكتوب في الكود يُعرض محتوى حيًّا،
 * فالسطر يظهر حين يدخل المالك الرقمين في اللوحة ويفعّله وينشر (يثبته `rating-site.spec.ts` على نادي
 * الموقع العام). هنا: لا سطر ولا غلاف فارغ مكانه ولا ترميز تقييم في البيانات المنظَّمة.
 */
const PATHS = ["/", "/memberships", "/en", "/en/memberships"] as const;

for (const path of PATHS) {
  test(`بلا إعداد منشور لا سطر تقييم: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByTestId("rating-line")).toHaveCount(0);
    await expect(page.locator("#top p:empty")).toHaveCount(0);
    const body = await page.locator("body").innerText();
    expect(body).not.toContain("في جوجل");
    expect(body).not.toContain("Google reviews");
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.join("\n")).not.toMatch(/aggregateRating|ratingValue|reviewCount/i);
  });
}

test("ولا في llms.txt", async ({ request }) => {
  const text = await (await request.get("/llms.txt")).text();
  expect(text).not.toContain("جوجل");
  expect(text).not.toContain("Google reviews");
});
