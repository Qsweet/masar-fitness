import { expect, type Page } from "@playwright/test";
import { testDb } from "./payments-support";

/**
 * عدّة اختبارات قسم الاشتراكات بشبكة البطاقات (القرار 137): مبدّل المدة فوق بطاقة لكل اشتراك بزر شرائها
 * الخاص. البيانات من بذرة المعاينة، والخادم الأول (الشراء مغلق): زر كل بطاقة رابط واتساب يسمّي اشتراكها.
 */
export const PLANS = [
  {
    slug: "three-months",
    nameAr: "3 أشهر + شهر مجانًا",
    price: "699",
    duration: "4 أشهر، منها شهر مجانًا",
  },
  {
    slug: "six-months",
    nameAr: "6 أشهر + شهران مجانًا",
    price: "999",
    duration: "8 أشهر، منها شهران مجانًا",
  },
  {
    slug: "one-year",
    nameAr: "12 شهرًا + شهران مجانًا",
    price: "1,499",
    duration: "14 شهرًا، منها شهران مجانًا",
  },
] as const;
export type SeedPlan = (typeof PLANS)[number];
/** الاختيار الأول من الخادم: الأوفر شهريًا. */
export const DEFAULT_PLAN = PLANS[2];
export const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** نادي بذرة المعاينة: الموقع العام يعرض باقاته، والاختبار يراها وحدها. */
const SITE_CLUB = "masar-al-abtal";

/**
 * قاعدة الاختبار المشتركة تحتفظ بباقات أندية الاختبار من تشغيلات سابقة (ct-*). هذا المشروع يعمل قبل
 * أي مشروع ينشر باقات (playwright.config.ts)، فيؤرشف تلك البقايا ليرى الموقع الباقات الثلاث وحدها.
 * يُستدعى في أول كل ملف من ملفي المحدِّد.
 */
export async function archiveLeftoverPlans(): Promise<void> {
  const db = testDb();
  try {
    await db.product.updateMany({
      where: { status: "active", club: { slug: { not: SITE_CLUB } } },
      data: { status: "archived" },
    });
  } finally {
    await db.$disconnect();
  }
}

const GRID_MIN_WIDTH = 768;

/** تحت هذا العرض تظهر البطاقة المختارة وحدها (القرار 201). */
export function isPhone(page: Page): boolean {
  return (page.viewportSize()?.width ?? GRID_MIN_WIDTH) < GRID_MIN_WIDTH;
}

/** بطاقة اشتراك بعينه في الشبكة. */
export function card(page: Page, slug: string) {
  return page.locator(`#plans article[data-plan="${slug}"]`);
}

export function radio(page: Page, slug: string) {
  return page.locator(`#plans input[name="plan"][value="${slug}"]`);
}

/**
 * يختار المدة كما يفعل الزائر: نقرة على مقطعها في المبدّل. الراديو نفسه مخفي بصريًا داخل تسميته،
 * فالنقر يقع على التسمية لا عليه.
 */
export async function choose(page: Page, slug: string): Promise<void> {
  await page
    .locator("#plans label")
    .filter({ has: page.locator(`input[name="plan"][value="${slug}"]`) })
    .click();
  await expect(radio(page, slug)).toBeChecked();
  // قد يستقر المؤشر فوق بطاقة بعد تحرك الصفحة، وحدّ البطاقة تحته بلون التحويم لا بلون الإبراز
  await page.mouse.move(0, 0);
}

/** يفتح صفحة ويختار المدة فيها: بطاقتها ظاهرة على كل عرض. */
export async function openAndChoose(page: Page, path: string, slug: string): Promise<void> {
  await page.goto(path);
  await choose(page, slug);
}

/**
 * يختار المدة بالنقر على بطاقتها (عنوانها لا زرها): تحسين يعمل بعد الترطيب وحده، فيُعاد حتى يستجيب.
 * ثم يُبعَد المؤشر: حدّ البطاقة تحت المؤشر بلون التحويم لا بلون الإبراز.
 */
export async function chooseByCard(page: Page, slug: string): Promise<void> {
  await expect(async () => {
    await card(page, slug).getByRole("heading").click();
    await expect(radio(page, slug)).toBeChecked({ timeout: 500 });
  }).toPass();
  await page.mouse.move(0, 0);
}

/** زر شراء البطاقة: أول عنصر تحكم فيها (رابط واتساب والشراء مغلق، وزر السلة وهو مفتوح). */
export function buyControl(page: Page, slug: string) {
  return card(page, slug).locator("a, button").first();
}

/** رسالة واتساب في زر شراء البطاقة. */
export async function ctaMessage(page: Page, slug: string): Promise<string> {
  const link = card(page, slug).getByRole("link", { name: /اشترك عبر واتساب|Join via WhatsApp/ });
  await expect(link).toHaveCount(1);
  const href = (await link.getAttribute("href")) ?? "";
  expect(new URL(href).hostname).toBe("wa.me");
  return new URL(href).searchParams.get("text") ?? "";
}

/**
 * البطاقات البارزة كما يراها الزائر: حدّها وزر شرائها بلون خلفية مقطع المبدّل المختار (أصفر الفعل).
 * تُقرأ الألوان المحسوبة لا أصناف الصفحة، فالاختبار يفشل إن برز غير المختار أو لم يبرز أحد.
 */
export function highlighted(page: Page): Promise<string[]> {
  return page.locator("#plans").evaluate((section) => {
    const tab = section.querySelector('input[name="plan"]:checked')?.closest("label");
    const cards = [...section.querySelectorAll<HTMLElement>("article[data-plan]")];
    const colour = (
      element: Element | null | undefined,
      property: "backgroundColor" | "borderTopColor",
    ) => (element ? getComputedStyle(element)[property] : "");
    // اشتراك واحد بلا مبدّل: المرجع زر بطاقته نفسها
    const accent = tab
      ? colour(tab, "backgroundColor")
      : colour(cards[0]?.querySelector("a, button"), "backgroundColor");
    return cards
      .filter(
        (item) =>
          colour(item, "borderTopColor") === accent &&
          colour(item.querySelector("a, button"), "backgroundColor") === accent,
      )
      .map((item) => item.dataset.plan ?? "");
  });
}

/** البطاقة البارزة هذه وحدها، بعد انتهاء انتقال اللون. */
export async function expectHighlighted(page: Page, slug: string): Promise<void> {
  await expect
    .poll(() => highlighted(page), { message: `البطاقة البارزة: ${slug}` })
    .toEqual([slug]);
}

/**
 * الاشتراك مختار: راديوه وحده مفعّل، وبطاقته وحدها بارزة بزرها الأصفر (بعد انتهاء انتقال اللون)،
 * وزر شرائها يسمّيه في رسالة واتساب.
 */
export async function expectSelected(page: Page, plan: SeedPlan) {
  await expect(radio(page, plan.slug)).toBeChecked();
  await expect(page.locator('#plans input[name="plan"]:checked')).toHaveCount(1);
  await expectHighlighted(page, plan.slug);
  const visible = page.locator("#plans article[data-plan]").filter({ visible: true });
  await expect(visible).toHaveCount(isPhone(page) ? 1 : PLANS.length);
  await expect(card(page, plan.slug)).toBeVisible();
  expect(await ctaMessage(page, plan.slug)).toContain(plan.nameAr);
}
