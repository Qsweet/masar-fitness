import { expect, test, type Page } from "@playwright/test";
import { choose } from "./plan-picker-support";

/** أقسام الرئيسية بلغة قالب «نبض» (القرار 49): الواجهة والمرافق والأسعار. البيانات من بذرة المعاينة. */
const ANNUAL = { slug: "one-year" };
const FACILITY_CARDS = [
  "صالة الحديد",
  "التمارين الوظيفية",
  "الحصص الجماعية",
  "المسبح",
  "الساونا والجاكوزي والبخار",
];
/** مزايا الاشتراك بأسماء شروط النادي الحالية، وهي نفسها أسماء المرافق. */
const BENEFITS = [
  "صالة الحديد",
  "التمارين الوظيفية",
  "الحصص الجماعية",
  "المسبح",
  "الجاكوزي",
  "الساونا",
  "البخار",
];

function durations(page: Page) {
  return page.getByRole("group", { name: "مدد الاشتراك" });
}

/** بطاقات شبكة الاشتراكات (القرار 137): بطاقة لكل اشتراك، وعلى الهاتف تظهر المختارة وحدها (القرار 201). */
function cards(page: Page) {
  return page.locator("#plans article[data-plan]");
}

/** أسفل كل من زر العضويات ورابط التجربة وسطر السعر. */
function heroBottoms(page: Page): Promise<number[]> {
  return page.locator("#top").evaluate((hero) =>
    ['a[href="#plans"]', 'a[href$="/trial"]', '[data-testid="hero-price"]'].map((selector) => {
      const box = hero.querySelector(selector)?.getBoundingClientRect();
      return Math.round(box?.bottom ?? Number.NaN);
    }),
  );
}

/** آخر ما يُرى من أول شاشة: أعلى شريط التبويب على الهاتف. */
async function firstScreenFloor(page: Page, height: number): Promise<number> {
  const tabs = page.getByRole("navigation", { name: /^(التنقل السريع|Quick navigation)$/ });
  return (await tabs.count()) > 0 ? ((await tabs.boundingBox())?.y ?? 0) : height;
}

test.describe("الواجهة", () => {
  test("العنوان من تصميم المالك بسطرين، وفوقه سطر يسمّي النادي والمدينة", async ({ page }) => {
    await page.goto("/");
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toContainText("أقوى نسخة منك");
    await expect(title).toContainText("تبدأ هنا.");
    await expect(page.locator("#top")).toContainText("نادي مسار الأبطال الرياضي · للرجال في بريدة");
  });

  test("الفيديو صامت متكرر بزر إيقاف ظاهر، والفعل واحد وتحته أقل سعر معروض", async ({ page }) => {
    await page.goto("/");
    const hero = page.locator("#top");
    const pause = hero.getByRole("button", { name: "أوقف الفيديو" });
    await expect(pause).toBeVisible();
    // الزر غير محجوب بزر المحادثة العائم ولا بشريط التبويب: هو العنصر الأعلى عند مركزه
    const box = await pause.boundingBox();
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest("button")?.textContent ?? "",
      [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2],
    );
    expect(hit).toContain("أوقف الفيديو");
    await expect(hero.getByRole("button")).toHaveCount(1);
    await expect(hero.getByRole("link", { name: "اكتشف العضويات" })).toHaveAttribute(
      "href",
      "#plans",
    );
    await expect(hero.getByRole("link", { name: "جرّب النادي مجانًا" })).toHaveAttribute(
      "href",
      "/trial",
    );
    // السعر الحي نفسه الذي على بطاقة السنوي، لا رقم مكتوب في النص
    const total = "1,499";
    await expect(hero.getByTestId("hero-price")).toContainText(`مع الاشتراك السنوي بقيمة ${total}`);
    await expect(cards(page).last()).toContainText(total);
  });

  for (const width of [320, 360, 390, 768, 1440]) {
    test(`الفعلان والسعر في أول شاشة بلا تداخل بعرض ${String(width)}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const height = width < 768 ? 700 : 900;
      await page.setViewportSize({ width, height });
      for (const path of ["/", "/en"]) {
        await page.goto(path);
        const [action, trial, price] = await heroBottoms(page);
        expect(trial, path).toBeGreaterThanOrEqual(action ?? height);
        expect(price, path).toBeGreaterThan(trial ?? height);
        expect(price, path).toBeLessThanOrEqual(await firstScreenFloor(page, height));
      }
    });
  }

  test("شريط الأرقام لا يُرسم برقم واحد: التقييم وعدد الأجهزة ينتظران إدخال المالك", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("region", { name: "النادي بالأرقام" })).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("+60");
    await expect(page.locator("main")).not.toContainText("أكثر من 60");
  });
});

test.describe("المرافق", () => {
  test("خمس بطاقات بصور النادي، والمسبح بمرساته وعمقه، وكلها ضمن الاشتراك", async ({ page }) => {
    await page.goto("/");
    const section = page.locator("#facilities");
    // لا عدد في السطر التعريفي، ولا بطاقة بلا صورة
    await expect(section).toContainText("مرافق النادي كلها ضمن اشتراكك.");
    await expect(section.locator("li img")).toHaveCount(FACILITY_CARDS.length);
    await expect(section.getByRole("heading", { level: 3 })).toHaveText(FACILITY_CARDS);
    // القائمة المفصلة في صفحة المرافق وحدها، ومرساة «من نحن» القديمة تصل إلى هذا القسم
    await expect(section.getByTestId("facility-list")).toHaveCount(0);
    await expect(section.locator("#about")).toHaveCount(1);
    await section.getByRole("link", { name: "شاهد كل المرافق" }).click();
    await expect(page).toHaveURL(/\/facilities$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("مرافق النادي");
    await expect(page.locator("#about")).toContainText("أكثر من صالة حديد");
    await expect(page.getByRole("link", { name: "اكتشف العضويات" })).toHaveAttribute(
      "href",
      "/memberships",
    );
    // قائمة المرافق من اللوحة: المؤكد وحده، والساونا وغرفة البخار كلاهما موجود
    const list = section.getByTestId("facility-list");
    await expect(list.getByRole("listitem")).toHaveCount(6);
    await expect(list).toContainText("ساونا");
    await expect(list).toContainText("غرفة بخار");
    await expect(section.locator("#water")).toContainText("متدرج العمق");
    await expect(section.locator("#water")).toContainText("عمق من 1.5 إلى 3.5 متر");
    await expect(section.getByText("ضمن الاشتراك")).toHaveCount(FACILITY_CARDS.length);
  });

  test("مزايا صفحة الاشتراك بأسماء المرافق نفسها، وتحت الشبكة مرة واحدة لا في كل بطاقة", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(cards(page)).toHaveCount(3);
    for (const card of await cards(page).all()) {
      await expect(card.getByRole("list")).toHaveCount(0);
      // زر واحد لكل بطاقة في الرئيسية: لا رابط «تفاصيل» ينافسه
      await expect(card.getByRole("link", { includeHidden: true })).toHaveCount(1);
    }
    await expect(page.locator("#plans #compare").getByRole("listitem")).toHaveText([
      "يشمل جميع مرافق النادي",
      "تجميد 5 أيام لكل شهر مدفوع",
      "يبدأ من يوم الدفع",
    ]);
    await page.goto(`/memberships/${ANNUAL.slug}`);
    const benefits = page.locator("section", {
      has: page.getByRole("heading", { name: "يشمل الاشتراك" }),
    });
    await expect(benefits.getByRole("listitem")).toHaveText(BENEFITS);
  });

  test("مع تقليل الحركة: الأقسام ظاهرة كاملة بلا حركة دخول", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const card = page.locator("#facilities li").last();
    await expect(card).toHaveCSS("opacity", "1");
    await expect(card).toHaveCSS("animation-name", "none");
  });
});

test.describe("بطاقات الأسعار", () => {
  test("طرق الدفع لا تُعرض والشراء الإلكتروني مغلق: كل زر شراء واتساب صريح، والسطر الصادق في الصفحة", async ({
    page,
  }) => {
    const note = "الدفع الإلكتروني المباشر قيد التجهيز. الاشتراك حاليًا عبر واتساب النادي.";
    for (const path of ["/", "/memberships"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "طرق الدفع" }), path).toHaveCount(0);
      // لا زر سلة ولا «اختر» يوهم بشراء إلكتروني: زر كل بطاقة رابط واتساب باسمه
      await expect(page.locator("#plans form"), path).toHaveCount(0);
      for (const card of await cards(page).all()) {
        await expect(card.locator("a", { hasText: "اشترك عبر واتساب" }), path).toHaveAttribute(
          "href",
          /^https:\/\/wa\.me\//,
        );
      }
      await expect(page.getByRole("contentinfo"), path).toContainText(
        "الاشتراك حاليًا عبر واتساب النادي",
      );
    }
    const planPage = `/memberships/${ANNUAL.slug}`;
    await page.goto(planPage);
    await expect(page.getByRole("heading", { name: "طرق الدفع" })).toHaveCount(0);
    await expect(page.locator("#top")).toContainText(note);
  });

  test("كل بطاقة: المدة كاملة والإجمالي وسطر شهري واحد، وكلها ظاهرة معًا", async ({ page }) => {
    await page.goto("/");
    await expect(durations(page).getByRole("radio")).toHaveCount(3);
    // ترتيب واحد بالمدة: 3 ← 6 ← 12 (الأوفر شهريًا آخرها بشارته)
    const expected = [
      ["4 أشهر، منها شهر مجانًا", "699", "نحو 175 ⃁ شهريًا"],
      ["8 أشهر، منها شهران مجانًا", "999", "ما يعادل نحو 125 ⃁ شهريًا"],
      ["14 شهرًا، منها شهران مجانًا", "1,499", "ما يعادل نحو 107 ⃁ شهريًا"],
    ] as const;
    await expect(cards(page)).toHaveCount(expected.length);
    for (const [index, [duration, price, monthly]] of expected.entries()) {
      const card = cards(page).nth(index);
      await choose(page, (await card.getAttribute("data-plan")) ?? "");
      await expect(card).toBeVisible();
      await expect(card.getByRole("img", { name: duration })).toBeVisible();
      await expect(card).toContainText(`${price} ⃁`);
      await expect(card).toContainText(monthly);
    }
  });

  test("عرض الأصدقاء عرضُ واجهة مخفي حتى يُظهره المالك: لا قسم عروض ولا سعره", async ({ page }) => {
    for (const path of ["/", "/memberships"]) {
      await page.goto(path);
      await expect(page.locator("#offers")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText("3,999");
    }
  });
});

test.describe("الظهور عند التمرير", () => {
  // القرار 112: الإخفاء من وحدة المتصفح وحدها ولما تحت الشاشة. مع تقليل الحركة (اللقطة الكاملة)
  // لا شيء مخفي؛ وبلا JavaScript (الزاحف) في motion.spec.ts
  test("بطاقات الأقسام مرئية كلها مع تقليل الحركة: لا شفافية صفرية تنتظر التمرير", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });
    const reveals = page.locator("[data-reveal], [data-reveal='stagger'] > *");
    expect(await reveals.count()).toBeGreaterThan(0);
    const hidden = await reveals.evaluateAll(
      (elements) =>
        elements.filter((element) => Number(getComputedStyle(element).opacity) < 1).length,
    );
    expect(hidden).toBe(0);
  });
});

test("الأسعار بعد الواجهة وسطر المرافق مباشرة، والسطر أربع كلمات بلا بطاقات", async ({ page }) => {
  await page.goto("/");
  const ids = await page
    .locator("main section[id]")
    .evaluateAll((nodes) => nodes.map((node) => node.id));
  expect(ids.slice(0, 3)).toEqual(["top", "highlights", "plans"]);
  const strip = page.locator("#highlights");
  await expect(strip.getByRole("listitem")).toHaveText([
    "مسبح داخلي",
    "ساونا وجاكوزي",
    "حصص جماعية",
    "أجهزة Life Fitness",
  ]);
  await expect(strip.locator("bdi")).toHaveText(["Life Fitness"]);
  await expect(strip.locator("bdi")).toHaveCSS("white-space", "nowrap");
});

test.describe("الرئيسية المختصرة على الهاتف (القرار 175)", () => {
  test("المرافق صور بأسمائها، والبرامج ببطاقة صغيرة، ولا تمرير أفقي", async ({
    page,
    viewport,
  }) => {
    await page.goto("/");
    const phone = (viewport?.width ?? 0) < 640;
    const water = page.locator("#water");
    await expect(water.getByRole("heading", { name: "المسبح" })).toBeVisible();
    await expect(water.getByText("متدرج العمق")).toBeVisible({ visible: !phone });
    await expect(
      page.locator("#services").getByText("ليس علاجًا طبيعيًا", { exact: false }),
    ).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("الأوقات مختصرة برابط إلى صفحة الموقع، وفيها ملاحظتا المسبح والإجازات", async ({ page }) => {
    await page.goto("/");
    await page.locator("#hours").getByRole("link", { name: "الموقع والأوقات" }).click();
    await expect(page).toHaveURL(/\/location$/);
    const card = page.getByTestId("location-hours");
    await expect(card).toContainText("السبت – الخميس");
    await expect(card).toContainText("معالجة المياه");
    await expect(card).toContainText("قد تتغير الأوقات");
  });
});
