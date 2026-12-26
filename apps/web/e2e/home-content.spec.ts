import { expect, test, type Page } from "@playwright/test";

/** محتوى الرئيسية الحقيقي (docs/CLUB_FACTS.md): البرامج والأوقات والآراء والتواصل والتذييل. */
const TAB_BAR = /^(?:التنقل السريع|Quick navigation)$/;
const TOUCH_TARGET = 44;

/** كل تبويب داخل الشاشة بهدف لمس كامل، ولا شيء في الشريط يحتاج تمريرًا أفقيًا. */
async function expectTabsFit(page: Page, width: number): Promise<void> {
  const list = page.getByRole("navigation", { name: TAB_BAR }).getByRole("list");
  const size = await list.evaluate((node) => ({
    overflow: node.scrollWidth - node.clientWidth,
    tabs: Array.from(node.querySelectorAll("a"), (link) => {
      const { left, right, width: across, height } = link.getBoundingClientRect();
      return { left, right, smallest: Math.min(across, height) };
    }),
  }));
  expect(size.overflow, `${page.url()} ${String(width)}`).toBe(0);
  expect(size.tabs.length).toBeGreaterThan(0);
  expect(Math.min(...size.tabs.map((tab) => tab.smallest))).toBeGreaterThanOrEqual(TOUCH_TARGET);
  expect(Math.min(...size.tabs.map((tab) => tab.left))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...size.tabs.map((tab) => tab.right))).toBeLessThanOrEqual(width);
}

test.describe("البرامج", () => {
  test("ثلاث بطاقات بلا سعر (أسعار البرامج لم تُؤكَّد): وصف من اللوحة، ورابط واحد إلى صفحة البرنامج", async ({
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
    await expect(services.getByRole("link")).toHaveCount(3);
    const rehab = cards.filter({ hasText: "تأهيل" });
    await expect(rehab).toContainText("ليس علاجًا طبيعيًا");
    // لا سعر ولا عدد حصص في القسم كله: الأسعار تدخل من الكتالوج بعد تأكيد المالك
    await expect(services).not.toContainText(/⃁|\d{3}/);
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
  test("النموذج يحفظ الاستفسار في خادمنا وحده ثم يفتح واتساب برسالة جاهزة (القرار 162)", async ({
    page,
  }) => {
    const sent: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET" || request.url().startsWith("https://wa.me/")) {
        sent.push(request.url());
      }
    });
    await page.route("https://wa.me/**", (route) => route.fulfill({ status: 200, body: "ok" }));
    await page.goto("/location");
    // قبل الإرسال: بعده عنوان الصفحة عنوان واتساب
    const siteOrigin = new URL(page.url()).origin;
    const form = page.locator("#contact form");
    await expect(form.getByRole("button", { name: "أرسل عبر واتساب" })).toHaveAccessibleDescription(
      /نحفظ ما تكتبه هنا لمتابعة استفسارك/,
    );
    await form.getByLabel("الاسم").fill("سعد");
    await form.getByLabel("ما الذي يهمك؟").selectOption({ label: "تعليم السباحة" });
    const [request] = await Promise.all([
      page.waitForRequest(/^https:\/\/wa\.me\//),
      form.getByRole("button", { name: "أرسل عبر واتساب" }).click(),
    ]);
    const url = new URL(request.url());
    expect(url.pathname).toBe("/966553240111");
    expect(url.searchParams.get("text")).toBe("مرحبًا، أنا سعد.\nأستفسر عن: تعليم السباحة.");
    // طلب حفظ واحد إلى موقعنا نفسه (لا طرف ثالث)، وقبل فتح واتساب
    expect(sent).toHaveLength(2);
    expect(new URL(sent[0] ?? "").origin).toBe(siteOrigin);
    expect(sent[1]).toBe(request.url());
  });

  test("الأوقات وفيها العنوان والاتجاهات وواتساب بلا خريطة مضمّنة، والهاتف في التذييل، ولا بريد غير مؤكد", async ({
    page,
  }) => {
    await page.goto("/");
    const contact = page.locator("#contact");
    await expect(contact.locator("iframe")).toHaveCount(0);
    await expect(contact.getByRole("link", { name: "ابدأ الاتجاهات" })).toHaveAttribute(
      "href",
      /google\.com\/maps\/dir\/\?api=1&destination=26\.4077931/,
    );
    // البريد الرسمي لم يؤكده المالك: لا بريد في الصفحة حتى يدخله من اللوحة
    await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
    await expect(contact.getByRole("link", { name: "واتساب" })).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\/966553240111/,
    );
    await expect(
      page.getByRole("contentinfo").getByRole("link", { name: "016 324 0111" }),
    ).toHaveAttribute("href", "tel:+966163240111");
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

  test("شريط التبويب السفلي على الهاتف: التبويبات المقررة وحدها، بلا تمرير أفقي، والنشط بالأصفر", async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) >= 768, "الشريط خاص بالهاتف");
    await page.goto("/memberships");
    const bar = page.getByRole("navigation", { name: "التنقل السريع" });
    await expect(bar).toBeVisible();
    // قرار المالك (القرار 154): لا برامج ولا مدونة ولا واتساب في الشريط، ويلا ستارت مغلقة على هذا الخادم
    const tabs = bar.getByRole("link");
    await expect(tabs).toHaveText(["الرئيسية", "العضويات", "تجربة مجانية", "حسابي"]);
    const memberships = bar.getByRole("link", { name: "العضويات" });
    await expect(memberships).toHaveAttribute("href", "/memberships");
    await expect(memberships).toHaveAttribute("aria-current", "page");
    await expect(bar.locator("[aria-current]")).toHaveCount(1);
    // واتساب زر عائم فوق الشريط مباشرة، وقائمة الهاتف لما ليس في الشريط وحده: الخدمات والمرافق والموقع
    const chat = page.getByRole("link", { name: "راسلنا على واتساب" });
    expect(new URL((await chat.getAttribute("href")) ?? "").origin).toBe("https://wa.me");
    await page.locator("header summary").last().click();
    const menu = page.getByRole("navigation", { name: "قائمة الجوال" });
    await expect(menu.getByRole("link")).toHaveText([
      "التدريب الشخصي",
      "التأهيل الرياضي",
      "تعليم السباحة للكبار",
      "المرافق",
      "الموقع والأوقات",
    ]);
    for (const path of ["/", "/en"]) {
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        await expectTabsFit(page, width);
      }
    }
  });
});

/** حد العنوان اليومي (`LEAD_LIMITS.ipDay`): ما بعده لا يُقرأ ولا يُحفظ. */
const IP_DAILY_LIMIT = 15;
const MOBILE_SUFFIX_DIGITS = 8;
const OCTET = 256;

/** جوال سعودي عشوائي كما يكتبه الزائر: التجربة واحدة لكل جوال، فلكل اختبار رقمه. */
function randomLocalMobile(): string {
  const suffix = Math.floor(Math.random() * 10 ** MOBILE_SUFFIX_DIGITS);
  return `05${String(suffix).padStart(MOBILE_SUFFIX_DIGITS, "0")}`;
}

async function requestPass(page: Page, mobile: string): Promise<void> {
  const form = page.locator("form");
  await form.getByLabel("الاسم الكامل").fill("خالد العتيبي");
  await form.getByLabel("رقم الجوال (السعودية)").fill(mobile);
  await form.getByRole("button", { name: /احجز تذكرة التجربة المجانية الآن/ }).click();
}

test.describe("التجربة المجانية", () => {
  // عنوان لكل اختبار: حد العنوان المشترك لا يتراكم بين الاختبارات ولا بين تشغيلين متقاربين
  test.beforeEach(async ({ page }) => {
    const octet = () => String(Math.floor(Math.random() * OCTET));
    await page.context().setExtraHTTPHeaders({
      "x-forwarded-for": `198.51.${octet()}.${octet()}`,
    });
  });

  test("سطر الخصوصية قبل الزر والزر موصوف به", async ({ page }) => {
    await page.goto("/trial");
    const form = page.locator("form");
    const submit = form.getByRole("button", { name: /احجز تذكرة التجربة المجانية الآن/ });
    await expect(submit).toHaveAccessibleDescription(/نحفظ اسمك ورقم جوالك/);
    const order = await form.evaluate((node) => {
      const privacy = node.querySelector("#trial-privacy");
      const button = node.querySelector("button[type=submit]");
      return privacy !== null && button !== null
        ? privacy.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING
        : 0;
    });
    expect(order).toBeGreaterThan(0);
  });

  test("الخادم يصدر الرمز بعد جوال صحيح بتاريخ صلاحيته، ورابط التأكيد واتساب (القرار 162)", async ({
    page,
  }) => {
    const mobile = randomLocalMobile();
    const code = `MSR-DAY-${mobile.slice(-4)}`;
    await page.goto("/trial");
    const siteOrigin = new URL(page.url()).origin;
    const [saved] = await Promise.all([
      page.waitForRequest((request) => request.method() === "POST"),
      requestPass(page, mobile),
    ]);
    expect(new URL(saved.url()).origin).toBe(siteOrigin);
    const pass = page.getByRole("status");
    await expect(pass.getByText(code, { exact: true })).toBeVisible();
    // اليوم وحده، بلا وقت: لا يُفصح عن لحظة الطلب
    await expect(pass.getByTestId("trial-valid-until")).toHaveText(
      /^صالحة حتى \d{1,2} \S+ \d{4}\D*$/,
    );
    await expect(pass.getByTestId("trial-valid-until")).not.toHaveText(/\d:\d/);
    await expect(pass.getByText(/أبرز هذا الرمز عند الاستقبال/)).toBeVisible();
    const href = await pass
      .getByRole("link", { name: /تأكيد الموعد عبر واتساب/ })
      .getAttribute("href");
    const confirm = new URL(href ?? "");
    expect(confirm.origin).toBe("https://wa.me");
    expect(confirm.searchParams.get("text")).toContain(`(${code})`);
  });

  test("ما لم يُحفظ لا رمز له: بعد حد المحاولات يكمل الزائر عبر واتساب برسالة جاهزة", async ({
    page,
  }) => {
    test.slow();
    const mobile = randomLocalMobile();
    // الأولى تصدر التذكرة وما بعدها يرجعها نفسها؛ بعد حد العنوان اليومي لا يُقرأ شيء ولا يُحفظ
    for (let attempt = 0; attempt < IP_DAILY_LIMIT; attempt += 1) {
      await page.goto("/trial");
      await requestPass(page, mobile);
      await expect(page.getByRole("status").getByText(/^MSR-DAY-\d{4}$/)).toBeVisible();
    }
    await page.goto("/trial");
    await requestPass(page, randomLocalMobile());
    const notice = page.getByTestId("trial-unsaved");
    await expect(notice).toContainText("لم نتمكن من تسجيل طلبك الآن، فلم تصدر تذكرة.");
    await expect(page.getByText(/MSR-DAY-/)).toHaveCount(0);
    const href = await notice.getByRole("link", { name: /واتساب/ }).getAttribute("href");
    const direct = new URL(href ?? "");
    expect(direct.origin).toBe("https://wa.me");
    expect(direct.searchParams.get("text")).toContain(
      "أرغب في حجز تجربة مجانية. الاسم: خالد العتيبي",
    );
  });

  test("اسم كله محارف لا تُرى لا يُرسل", async ({ page }) => {
    await page.goto("/trial");
    const form = page.locator("form");
    const name = form.getByLabel("الاسم الكامل");
    await name.fill("\u3164\u2800");
    await form.getByLabel("رقم الجوال (السعودية)").fill("0551234567");
    let posted = false;
    page.on("request", (request) => {
      posted ||= request.method() === "POST";
    });
    await form.getByRole("button", { name: /احجز تذكرة التجربة المجانية الآن/ }).click();
    await expect(name).toHaveValue("");
    await expect(page.getByRole("status")).toHaveCount(0);
    expect(posted).toBe(false);
  });

  test("جوال غير صحيح: الخادم يرفضه، فخطأ بجانب الحقل ولا رمز", async ({ page }) => {
    await page.goto("/trial");
    const form = page.locator("form");
    await form.getByLabel("الاسم الكامل").fill("خالد");
    await form.getByLabel("رقم الجوال (السعودية)").fill("12345");
    await form.getByRole("button", { name: /احجز تذكرة التجربة المجانية الآن/ }).click();
    await expect(form.getByRole("alert")).toHaveText("اكتب رقم جوال سعودي صحيحًا، مثل 05XXXXXXXX.");
    await expect(page.getByText(/MSR-DAY-/)).toHaveCount(0);
  });
});
