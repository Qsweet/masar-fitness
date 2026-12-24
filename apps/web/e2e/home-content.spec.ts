import { expect, test } from "@playwright/test";

/** محتوى الرئيسية الحقيقي (docs/CLUB_FACTS.md): البرامج والأوقات والآراء والتواصل والتذييل. */

test.describe("البرامج", () => {
  test("ثلاث بطاقات بلا سعر (أسعار البرامج لم تُؤكَّد): وصف من اللوحة، وصفحة البرنامج، وواتساب", async ({
    page,
  }) => {
    await page.goto("/");
    const services = page.locator("#services");
    const cards = services.getByRole("listitem").filter({ has: page.getByRole("heading") });
    await expect(cards).toHaveCount(3);
    const training = cards.filter({ hasText: "التدريب الشخصي" });
    await expect(training).toContainText("السعر عند التواصل");
    await expect(training.getByRole("link", { name: /تفاصيل البرنامج/ })).toHaveAttribute(
      "href",
      "/programs/personal-training",
    );
    const href = await training
      .getByRole("link", { name: /استفسر عبر واتساب/ })
      .getAttribute("href");
    expect(new URL(href ?? "").searchParams.get("text")).toBe(
      "مرحبًا، أرغب في الاستفسار عن «التدريب الشخصي».",
    );
    const rehab = cards.filter({ hasText: "تأهيل" });
    await expect(rehab).toContainText("ليس علاجًا طبيعيًا");
    // لا سعر ولا عدد حصص في القسم كله: الأسعار تدخل من الكتالوج بعد تأكيد المالك
    await expect(services).not.toContainText(/ر\.س|\d{3}/);
    await expect(services).not.toContainText("الباقات والأسعار");
    await expect(services).not.toContainText("BE STRONG 45");
    await expect(services).not.toContainText("قيد الإعداد");
  });
});

test.describe("الأوقات والآراء", () => {
  test("ساعات النادي والمسبح كما في موقع النادي، في جدولين حقيقيين", async ({ page }) => {
    await page.goto("/");
    const hours = page.locator("#hours");
    const club = hours.getByRole("table", { name: "النادي" });
    await expect(club.getByRole("row")).toHaveText([
      /السبت – الخميس\s*6:00 ص – 2:00 ص/,
      /الجمعة\s*1:00 م – 12:00 ص/,
    ]);
    const pool = hours.getByRole("table", { name: "المسبح" });
    await expect(pool.getByRole("row")).toHaveText([
      /السبت – الخميس\s*8:00 ص – 11:30 م/,
      /الجمعة\s*3:00 م – 9:00 م/,
    ]);
    await expect(hours).not.toContainText("رمضان");
  });

  test("لا تقييم ولا آراء قبل أن يدخلها المالك: القسم لا يُرسم، ولا اسم صاحب رأي في الصفحة", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "ماذا يقول أعضاؤنا" })).toHaveCount(0);
    await expect(page.getByTestId("rating-badge")).toHaveCount(0);
    await expect(page.locator("main blockquote")).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("1,841");
    await expect(page.locator("main")).not.toContainText("مسعود");
  });
});

test.describe("التواصل والتذييل", () => {
  test("النموذج يفتح واتساب برسالة جاهزة ولا يرسل شيئًا إلى الخادم", async ({ page }) => {
    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") {
        posts.push(request.url());
      }
    });
    await page.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
    await page.goto("/");
    const form = page.locator("#contact form");
    await form.getByLabel("الاسم").fill("سعد");
    await form.getByLabel("ما الذي يهمك؟").selectOption({ label: "تعليم السباحة" });
    const [request] = await Promise.all([
      page.waitForRequest(/^https:\/\/wa\.me\//),
      form.getByRole("button", { name: "أرسل عبر واتساب" }).click(),
    ]);
    const url = new URL(request.url());
    expect(url.pathname).toBe("/966553240111");
    expect(url.searchParams.get("text")).toBe("مرحبًا، أنا سعد.\nأستفسر عن: تعليم السباحة.");
    expect(posts).toEqual([]);
  });

  test("الخريطة رابط إلى Google بلا تضمين، والهاتف، ولا بريد غير مؤكد", async ({ page }) => {
    await page.goto("/");
    const contact = page.locator("#contact");
    await expect(contact.locator("iframe")).toHaveCount(0);
    await expect(contact.getByRole("link", { name: "افتح الخريطة" })).toHaveAttribute(
      "href",
      /google\.com\/maps\/dir\/\?api=1&destination=26\.4077931/,
    );
    // البريد الرسمي لم يؤكده المالك: لا بريد في الصفحة حتى يدخله من اللوحة
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
    await expect(contact.getByRole("link", { name: "016 324 0111" })).toHaveAttribute(
      "href",
      "tel:+966163240111",
    );
  });

  test("التذييل: لا رقم سجل قبل تأكيد المالك، والعنوان الظاهر، والحسابات الأربعة، والسطر الصادق", async ({
    page,
  }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer).not.toContainText("7003597346");
    // العنوان المؤكد من ملف Google الرسمي (جواب المالك 2026-11-28): الدائري الغربي
    await expect(footer).toContainText("4870 الطريق الدائري الغربي، 8177، حي الرحاب، بريدة 52581");
    await expect(page.locator("body")).not.toContainText("الشمالي");
    await expect(footer.getByRole("link", { name: "الاتجاهات", exact: true })).toHaveAttribute(
      "href",
      /google\.com\/maps\/dir\/\?api=1&destination=26\.4077931/,
    );
    await expect(footer.getByTestId("footer-hours")).toContainText("أوقات المسبح");
    await expect(footer.getByTestId("footer-hours")).toContainText("8:00 ص – 11:30 م");
    await expect(footer.getByRole("link", { name: "الشروط والأحكام" })).toHaveCount(0);
    await expect(footer.getByRole("list", { name: "حساباتنا" }).getByRole("link")).toHaveCount(4);
    await expect(footer.getByRole("link", { name: "إنستجرام" })).toHaveAttribute(
      "href",
      "https://www.instagram.com/Mmastersway",
    );
    await expect(footer).toContainText("الاشتراك حاليًا عبر واتساب النادي");
  });

  test("زر المحادثة العائم ظاهر في صفحة الاشتراكات على الهاتف والحاسوب ويفتح واتساب النادي", async ({
    page,
  }) => {
    await page.goto("/memberships");
    // لا شريط ملخص يحمل واتساب (القرار 137): الزر العائم طريقه الثابت في كل مقاس
    const chat = page.getByRole("link", { name: "راسلنا على واتساب" });
    await expect(chat).toHaveCount(1);
    await expect(chat).toBeVisible();
    const href = await chat.getAttribute("href");
    expect(new URL(href ?? "").origin).toBe("https://wa.me");
  });

  test("شريط التبويب السفلي على الهاتف: أربع وجهات، والنشط معلَّم، ولا يلا ستارت وهي مغلقة", async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) >= 768, "الشريط خاص بالهاتف");
    await page.goto("/memberships");
    const bar = page.getByRole("navigation", { name: "التنقل السريع" });
    await expect(bar).toBeVisible();
    const tabs = [
      { name: "الرئيسية", href: "/" },
      { name: "العضويات", href: "/memberships" },
      { name: "تجربة مجانية", href: "/trial" },
      { name: "حسابي", href: "/account" },
    ];
    await expect(bar.getByRole("link")).toHaveCount(tabs.length);
    for (const tab of tabs) {
      const link = bar.getByRole("link", { name: tab.name });
      await expect(link).toHaveAttribute("href", tab.href);
      const box = await link.boundingBox();
      expect(box?.height ?? 0, tab.name).toBeGreaterThanOrEqual(44);
    }
    await expect(bar.getByRole("link", { name: "العضويات" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);
    // يلا ستارت مغلقة على هذا الخادم: لا زر أوسط يقود إلى 404
    await expect(bar.getByRole("link", { name: "يلا ستارت" })).toHaveCount(0);
  });
});
