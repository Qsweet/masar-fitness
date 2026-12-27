import { expect, test, type Page } from "@playwright/test";
import { allSitemapsXml } from "./quality-support";

/** الأرقام من بذرة المعاينة: «3 أشهر + شهر مجانًا» 699 ⃁، و«12 شهرًا + شهران مجانًا» 1,499 ⃁. */
const ANNUAL = "12 شهرًا + شهران";
const QUARTER = "3 أشهر + شهر";
const TOOL = "/tools/cost-per-visit";

function result(page: Page) {
  return page.getByRole("region", { name: /إذا تمرنت|If you train/ });
}

test.describe("حاسبة تكلفة الزيارة", () => {
  test("‎?visits=3‎: نتيجة على الخادم لكل اشتراك، والأوفر معلَّم", async ({ page }) => {
    const response = await page.goto(`${TOOL}?visits=3`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("كم تكلفك الزيارة؟");
    await expect(result(page).getByRole("heading", { level: 2 })).toHaveText(
      "إذا تمرنت 3 مرات في الأسبوع",
    );
    await expect(result(page).getByRole("listitem")).toHaveCount(3);
    const annual = result(page).getByRole("listitem").filter({ hasText: ANNUAL });
    // ريالات صحيحة بلا هللات: 1,499 ÷ 182 زيارة = 8.24 ⇒ 8
    await expect(annual.locator("dd").first()).toHaveText("8 ⃁");
    await expect(annual).toContainText("1,499");
    await expect(annual).toContainText("الأكثر قيمة");
    await expect(
      result(page).getByRole("listitem").filter({ hasText: QUARTER }).locator("dd").first(),
    ).toHaveText("13 ⃁");
    await expect(page.getByRole("radio", { name: "3" })).toBeChecked();
    await expect(result(page)).toContainText("الرقم تقريبي");
  });

  test("قيمة غير صالحة ⇒ الافتراضية بلا عطل", async ({ page }) => {
    for (const query of [
      "?visits=abc",
      "?visits=0",
      "?visits=99",
      "?visits=2&visits=5",
      "?visits=%00",
    ]) {
      const response = await page.goto(`${TOOL}${query}`);
      expect(response?.status(), query).toBe(200);
      await expect(page.getByRole("radio", { name: "3" }), query).toBeChecked();
    }
  });

  test("النموذج يعمل بلا JavaScript ويعطي رابطًا قابلًا للمشاركة", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(TOOL);
    await page.getByRole("radio", { name: "7" }).check();
    await page.getByRole("button", { name: "احسب" }).click();
    await expect(page).toHaveURL(/\/tools\/cost-per-visit\?visits=7$/);
    await expect(
      result(page).getByRole("listitem").filter({ hasText: ANNUAL }).locator("dd").first(),
    ).toHaveText("4 ⃁");
    await context.close();
  });

  test("مع JavaScript: اختيار الرقم يحدّث النتيجة والرابط في مكانهما، وزر «احسب» مخفي", async ({
    page,
  }) => {
    await page.goto(`${TOOL}?visits=3`);
    await expect(page.getByRole("button", { name: "احسب" })).toBeHidden();
    await page.getByRole("radio", { name: "7" }).check();
    await expect(page).toHaveURL(/\/tools\/cost-per-visit\?visits=7$/);
    await expect(result(page).getByRole("heading", { level: 2 })).toHaveText(
      "إذا تمرنت 7 مرات في الأسبوع",
    );
    await expect(
      result(page).getByRole("listitem").filter({ hasText: ANNUAL }).locator("dd").first(),
    ).toHaveText("4 ⃁");
    // بلا إعادة تحميل: التركيز يبقى على الرقم المختار
    await expect(page.getByRole("radio", { name: "7" })).toBeFocused();
  });

  test("الإنجليزية: once وtwice", async ({ page }) => {
    await page.goto(`/en${TOOL}?visits=2`);
    await expect(result(page).getByRole("heading", { level: 2 })).toHaveText(
      "If you train twice a week",
    );
  });

  test("الرابط المعتمد بلا معامل الرابط", async ({ page, baseURL }) => {
    await page.goto(`${TOOL}?visits=5`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${baseURL ?? ""}${TOOL}`,
    );
  });

  // فحص الوصول الآلي للحاسبة باللغتين في a11y.spec.ts مع بقية الصفحات

  test("رابط الحاسبة في التذييل لا في مسار الشراء (القرار 175)", async ({ page }) => {
    await page.goto("/memberships");
    await expect(page.getByRole("main").locator(`a[href="${TOOL}"]`)).toHaveCount(0);
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: "حاسبة تكلفة الزيارة" }),
    ).toHaveAttribute("href", TOOL);
  });
});

// المدونة على المعاينة (المسودات) في blog.spec.ts

test.describe("ملفات الاكتشاف", () => {
  test("sitemap.xml: فهرس بأقسامه، والروابط المعتمدة باللغتين وبلا مدونة", async ({
    request,
    baseURL,
  }) => {
    const response = await request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("xml");
    expect(await response.text()).toContain("<sitemapindex");
    const xml = await allSitemapsXml(request);
    const origin = baseURL ?? "";
    for (const url of [
      `${origin}/`,
      `${origin}/en`,
      `${origin}/memberships/one-year`,
      `${origin}${TOOL}`,
    ]) {
      expect(xml, url).toContain(`<loc>${url}</loc>`);
    }
    expect(xml).toContain('hreflang="x-default"');
    expect(xml).not.toContain("/blog");
  });

  // الفهرسة مغلقة على هذا الخادم (القرار 105)؛ الحالة المفتوحة في indexable.spec.ts
  test("robots.txt على المعاينة: كل شيء ممنوع، ولا خريطة تُذكر", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    expect(body.trim()).toBe("User-Agent: *\nDisallow: /");
  });

  test("llms.txt: نص عادي بحقائق النادي", async ({ request, baseURL }) => {
    const response = await request.get("/llms.txt");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/plain");
    const body = await response.text();
    expect(body.startsWith("# مسار الأبطال الرياضي")).toBe(true);
    expect(body).toContain(`${baseURL ?? ""}/memberships`);
  });

  test("JSON-LD في الرئيسية: JSON صالح بالنادي مكانًا، ويحمل nonce الطلب", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(scripts).toHaveLength(1);
    const data = JSON.parse(scripts[0] ?? "") as { "@graph": { "@type": string }[] };
    expect(data["@graph"].map((node) => node["@type"])).toEqual([
      "Organization",
      "ExerciseGym",
      "WebSite",
      // أسئلة القسم الظاهر نفسها (القرار 203)
      "FAQPage",
    ]);

    const response = await request.get("/");
    const csp = response.headers()["content-security-policy"] ?? "";
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "missing";
    expect(await response.text()).toContain(`<script type="application/ld+json" nonce="${nonce}">`);
  });
});
