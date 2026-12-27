import { expect, test, type Browser } from "@playwright/test";
import { archiveLeftoverPlans, choose, DEFAULT_PLAN, PLANS } from "./plan-picker-support";

/**
 * زر شراء كل بطاقة على خادم الشراء المفتوح (القراران 85 و137): مشروع معزول قبل أي مشروع ينشر باقات،
 * فيرى الموقع باقات نادي المعاينة الثلاث وحدها، بـJavaScript ومن دونه. كل زر يفتح صفحة شراء اشتراك
 * بطاقته هو مباشرة (القرار 176)، سواء كانت البطاقة المختارة أو غيرها.
 */
const CHOOSE = "اختر";

function randomIp(): string {
  const octet = () => String(Math.floor(Math.random() * 254) + 1);
  return `10.${octet()}.${octet()}.${octet()}`;
}

test.beforeAll(archiveLeftoverPlans);

/** سلة جديدة لكل شراء: يفتح الرئيسية، يختار مدة (أو يترك الاختيار الأول)، ثم يضغط زر بطاقة بعينها. */
async function buyFromCard(
  browser: Browser,
  javaScriptEnabled: boolean,
  options: { readonly select?: string; readonly buy: string },
) {
  // زر غير المختارة: الشبكة كلها ظاهرة على الشاشة العريضة وحدها (القرار 201)
  const viewport = { width: options.select === undefined ? 1440 : 390, height: 844 };
  const context = await browser.newContext({
    javaScriptEnabled,
    reducedMotion: "reduce",
    viewport,
  });
  const page = await context.newPage();
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
  await page.goto("/");
  if (options.select !== undefined) {
    await choose(page, options.select);
  }
  await page
    .locator(`#plans article[data-plan="${options.buy}"]`)
    .getByRole("button", { name: CHOOSE })
    .click();
  await expect(page).toHaveURL(new RegExp(`/checkout/${options.buy}\\?added=[0-9a-f-]{36}$`, "u"));
  return { page, context };
}

for (const javaScriptEnabled of [true, false]) {
  const mode = javaScriptEnabled ? "بـJavaScript" : "بلا JavaScript";

  test(`زر البطاقة المختارة يضيف مدتها إلى السلة (${mode})`, async ({ browser }) => {
    for (const plan of PLANS) {
      const { page, context } = await buyFromCard(browser, javaScriptEnabled, {
        select: plan.slug,
        buy: plan.slug,
      });
      await expect(page.getByTestId("order-total"), plan.slug).toContainText(`${plan.price} ⃁`);
      await expect(page.locator("main"), plan.slug).toContainText(plan.nameAr);
      await context.close();
    }
  });

  test(`زر بطاقة غير المختارة يضيف اشتراكها هي لا المختار (${mode})`, async ({ browser }) => {
    const other = PLANS[1];
    const { page, context } = await buyFromCard(browser, javaScriptEnabled, { buy: other.slug });
    await expect(page.getByTestId("order-total")).toContainText(`${other.price} ⃁`);
    await expect(page.locator("main")).toContainText(other.nameAr);
    await expect(page.locator("main")).not.toContainText(DEFAULT_PLAN.nameAr);
    await context.close();
  });
}
