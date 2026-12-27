import { expect, test } from "@playwright/test";
import { expectNoOverflow } from "./settings-support";
import { allSitemapsXml } from "./quality-support";

/**
 * صفحات استيراد الموقع القديم بمحتواها الافتراضي (docs/research/OLD_SITE_GAP.md): صفحة الموقع، وصفحات
 * البرامج بلا سعر، والصفحتان القانونيتان غير منشورتين، وتحويل الروابط القديمة على الخادم الحقيقي.
 */
const ADDRESS = "4870 الطريق الدائري الغربي، 8177، حي الرحاب، بريدة 52581";

test.describe("صفحة الموقع والاتجاهات", () => {
  test("العنوان المؤكد ورمز Plus Code، وروابط خرائط بلا تضمين، والأوقات، وبلا مواقف مخترعة", async ({
    page,
  }) => {
    await page.goto("/location");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("موقع النادي والاتجاهات");
    const address = page.getByTestId("location-address");
    await expect(address).toContainText(ADDRESS);
    await expect(address).toContainText("CW53+4G");
    await expect(address.getByRole("link", { name: "افتح في خرائط Google" })).toHaveAttribute(
      "href",
      "https://maps.app.goo.gl/YBbFEXF2StKmbn137",
    );
    await expect(address.getByRole("link", { name: "ابدأ الاتجاهات" })).toHaveAttribute(
      "href",
      /google\.com\/maps\/dir\/\?api=1&destination=26\.4077931%2C43\.9038318/,
    );
    await expect(page.locator("iframe")).toHaveCount(0);
    const hours = page.getByTestId("location-hours");
    await expect(hours).toContainText("6:00 ص – 2:00 ص");
    await expect(hours).toContainText("8:00 ص – 11:30 م");
    await expect(page.getByTestId("location-note")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("المواقف");
    await expect(page.getByTestId("facility-list")).toContainText("غرفة بخار");
    // نموذج الاستفسار هنا لا في الرئيسية (القرار 175)، والنادي مكانًا في البيانات المنظَّمة
    await expect(page.locator("#contact form")).toBeVisible();
    const jsonLd = (
      await page.locator('script[type="application/ld+json"]').allTextContents()
    ).join();
    expect(jsonLd).toContain('"@type":"ExerciseGym"');
    await expectNoOverflow(page, "/location");
  });

  test("بالإنجليزية بعنوانها وبدائل اللغة", async ({ page }) => {
    await page.goto("/en/location");
    await expect(page.getByTestId("location-address")).toContainText(
      "4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581",
    );
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute(
      "href",
      /\/location$/,
    );
    await expectNoOverflow(page, "/en/location");
  });
});

test.describe("صفحات البرامج", () => {
  for (const [path, name] of [
    ["/programs/personal-training", "التدريب الشخصي"],
    ["/programs/rehab", "التأهيل الرياضي"],
    ["/programs/adult-swimming", "تعليم السباحة للكبار"],
  ] as const) {
    test(`${path}: وصف وسعر عند التواصل وواتساب، بلا رقم سعر`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
      const price = page.getByTestId("program-price");
      await expect(price).toContainText("السعر عند التواصل");
      const href = await price
        .getByRole("link", { name: "استفسر عبر واتساب" })
        .getAttribute("href");
      expect(new URL(href ?? "").pathname).toBe("/966553240111");
      expect(new URL(href ?? "").searchParams.get("text")).toContain(name);
      // لا سعر ولا عدد حصص من الموقع القديم قبل تأكيد المالك، ولا نقاط معلّقة
      await expect(page.locator("main")).not.toContainText(/⃁|ريال|\b(?:990|720|690)\b/);
      await expect(page.getByTestId("program-points")).toHaveCount(0);
      const faq = page.getByTestId("program-faq");
      await expect(faq.locator("details")).toHaveCount(3);
      await expect(faq).toContainText("للرجال من 18 عامًا فأكثر.");
      const jsonLd = (
        await page.locator('script[type="application/ld+json"]').allTextContents()
      ).join();
      expect(jsonLd).toContain('"@type":"Service"');
      expect(jsonLd).not.toContain('"@type":"Offer"');
      await expectNoOverflow(page, path);
    });
  }

  test("التأهيل بتنبيهه، وبرنامج مجهول 404", async ({ page }) => {
    await page.goto("/programs/rehab");
    await expect(page.getByTestId("program-note")).toContainText("ليس علاجًا طبيعيًا");
    const missing = await page.goto("/programs/be-strong-45");
    expect(missing?.status()).toBe(404);
  });

  test("روابط التذييل إلى صفحات البرامج والموقع", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer.getByRole("link", { name: "التأهيل الرياضي" })).toHaveAttribute(
      "href",
      "/programs/rehab",
    );
    await expect(footer.getByRole("link", { name: "الموقع والأوقات" })).toHaveAttribute(
      "href",
      "/location",
    );
    await expect(footer.getByRole("link", { name: "الأسئلة الشائعة" })).toHaveAttribute(
      "href",
      "/#faq",
    );
  });

  test("أسئلة ما قبل الاشتراك: مرة واحدة في الصفحة، وتُفتح بلوحة المفاتيح (القرار 203)", async ({
    page,
  }) => {
    for (const [path, question, answer] of [
      ["/", "هل يمكن تجميد الاشتراك؟", "60 يومًا للاشتراك السنوي"],
      ["/memberships", "هل يمكن تجميد الاشتراك؟", "60 يومًا للاشتراك السنوي"],
      ["/en/memberships", "Can I freeze my membership?", "60 days on the annual membership"],
    ] as const) {
      await page.goto(path);
      const faq = page.locator("#faq");
      await expect(faq).toHaveCount(1);
      const item = faq.locator("details", { hasText: question });
      const text = item.locator("p");
      await expect(text).toBeHidden();
      await item.locator("summary").focus();
      await page.keyboard.press("Enter");
      await expect(text).toBeVisible();
      await expect(text).toContainText(answer);
    }
  });
});

test.describe("الصفحتان القانونيتان مسودة", () => {
  for (const path of ["/terms", "/returns", "/en/terms", "/en/returns"]) {
    test(`${path} تردّ 404 حتى ينشرها المالك`, async ({ request }) => {
      expect((await request.get(path, { maxRedirects: 0 })).status()).toBe(404);
    });
  }

  test("ليستا في خريطة الموقع، وصفحات الموقع والبرامج فيها", async ({ request }) => {
    const xml = await allSitemapsXml(request);
    expect(xml).not.toContain("/terms");
    expect(xml).not.toContain("/returns");
    expect(xml).toContain("/location</loc>");
    expect(xml).toContain("/en/facilities</loc>");
    expect(xml).toContain("/en/programs/adult-swimming</loc>");
  });
});

/** وجهة التحويل مسارًا بمعاملاته ومرساته (الخادم يرسلها نسبية أو مطلقة على الأصل نفسه). */
function locationOf(location: string | undefined, baseURL: string | undefined): string {
  const url = new URL(location ?? "", baseURL);
  expect(url.origin).toBe(new URL(baseURL ?? "").origin);
  return `${url.pathname}${url.search}${url.hash}`;
}

test.describe("تحويل روابط الموقع القديم", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["/اشتراك-نادي-سنة-بريدة/p578113992", "/memberships/one-year"],
    ["/اشتراك-نادي-4-اشهر-بريدة/p1366726800", "/memberships"],
    ["/مدرب-شخصي-في-بريدة-8-حصص-تدريب-فردي/p1655018156", "/programs/personal-training"],
    ["/موقع-نادي-مسار-الأبطال-بريدة/page-874213302", "/location"],
    ["/من-نحن-نادي--رجالي-بريدة/page-41356177", "/#about"],
    ["/en/contact-us/page-821249906", "/#contact"],
    ["/p/سياسة-الخصوصية", "/privacy"],
    ["/باقات-اشتراك-نادي-بريدة/c329370004", "/memberships"],
    ["/blog/تمارين-الكارديو-لحرق-الدهون/a-43762865", "/blog"],
    ["/blog/author/1175227438", "/blog"],
    // بادئة ‎/ar‎ قبل رابط قديم: قفزة واحدة إلى الوجهة، لا قفزة للغة ثم قفزة للتحويل
    ["/ar/اشتراك-نادي-سنة-بريدة/p578113992", "/memberships/one-year"],
    ["/ar/contact-us/page-821249906", "/#contact"],
    ["/offers", "/memberships"],
    ["/agents.md", "/llms.txt"],
    // الشروط والاسترجاع لم تُنشرا: أقرب أب حي
    ["/شروط-إستخدام-مسار-الابطال/page-531594692", "/memberships"],
    ["/سياسة-الاستبدال--الاسترجاع-نادي-تاهيل-قريب/page-855201523", "/memberships"],
  ];

  for (const [old, target] of cases) {
    test(`${old} ← ${target} بتحويل دائم في قفزة واحدة`, async ({ request, baseURL }) => {
      const response = await request.get(encodeURI(old), { maxRedirects: 0 });
      expect(response.status()).toBe(301);
      expect(locationOf(response.headers().location, baseURL)).toBe(target);
      const landed = await request.get(encodeURI(old));
      expect(landed.status()).toBe(200);
    });
  }

  test("المراسي القديمة تصل إلى قسم موجود في الرئيسية", async ({ page }) => {
    await page.goto("/");
    for (const id of ["plans", "about", "contact", "facilities"]) {
      await expect(page.locator(`#${id}`), id).toBeVisible();
    }
  });

  test("معاملات الحملة تبقى، وما سواها يسقط", async ({ request, baseURL }) => {
    const url = `${encodeURI("/اشتراك-نادي-سنة-بريدة/p578113992")}?utm_source=ig&utm_campaign=x&gclid=abc&ref=1`;
    const response = await request.get(url, { maxRedirects: 0 });
    expect(locationOf(response.headers().location, baseURL)).toBe(
      "/memberships/one-year?gclid=abc&utm_source=ig&utm_campaign=x",
    );
  });

  test("مسارات الموقع الجديد لا تُحوَّل", async ({ request }) => {
    for (const path of ["/memberships/one-year", "/blog", "/en", "/location"]) {
      expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(200);
    }
  });
});
