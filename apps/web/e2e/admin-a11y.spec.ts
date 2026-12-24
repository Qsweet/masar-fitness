import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { base32Decode } from "@masar/domain";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import {
  codeFor,
  formAlert,
  newClub,
  newStaff,
  THEME_COOKIE,
  signIn,
  submitLogin,
  TEXT,
  userMenu,
  withFreshIp,
} from "./admin-support";
import { testDb } from "./payments-support";

/** فحص WCAG 2.2 AA الآلي (axe) لكل صفحة في اللوحة، بمقاسي المشروعين. */
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const NEW_PASSWORD = "silver-orchard-compass-36";
const THEMES = ["dark", "light"] as const;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function expectAccessible(page: Page, name: string): Promise<void> {
  // العنوان يصل ببث الصفحة بعد التنقل: ننتظره كي لا يفحص axe مستندًا لم يكتمل
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "?"}): ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(summary, name).toEqual([]);
}

for (const theme of THEMES) {
  test(`صفحات ما قبل اللوحة بلا مخالفات وصول آلية (${theme})`, async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL ?? "" }]);
    await preAuthJourney(page);
  });
}

async function preAuthJourney(page: Page): Promise<void> {
  const staff = await newStaff(db, await newClub(db), { role: "sales", mustChangePassword: true });
  await withFreshIp(page);
  await page.goto("/admin/login");
  await expectAccessible(page, "login");
  await submitLogin(page, staff.email, "wrong-password-entirely");
  await expect(formAlert(page)).toBeVisible();
  await expectAccessible(page, "login error");

  await submitLogin(page, staff.email, staff.password);
  await expect(page).toHaveURL(/\/admin\/password$/);
  await expectAccessible(page, "forced password");
  await page.getByLabel(TEXT.passwordFields.next).fill(NEW_PASSWORD);
  await page.getByLabel(TEXT.passwordFields.confirmation).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: TEXT.forcedPassword.submit }).click();

  await expect(page).toHaveURL(/\/admin\/enrol$/);
  await expectAccessible(page, "enrol");
  const secret = (await page.getByTestId("totp-secret").textContent()) ?? "";
  const key = base32Decode(secret) ?? new Uint8Array();
  await page.getByLabel(TEXT.enrol.code).fill(codeFor({ ...staff, totpSecret: key }));
  await page.getByRole("button", { name: TEXT.enrol.submit }).click();
  await expect(page).toHaveURL(/\/admin\/recovery-codes$/);
  await expectAccessible(page, "recovery codes");
}

test("خطوة التحقق برمز الاسترجاع بلا مخالفات وصول آلية", async ({ page }) => {
  const owner = await newStaff(db, await newClub(db), { withTotp: true });
  await withFreshIp(page);
  await submitLogin(page, owner.email, owner.password);
  await expect(page).toHaveURL(/\/admin\/verify$/);
  await page.getByText(TEXT.verify.recoveryTitle).click();
  await expectAccessible(page, "verify");
});

/** صفحات اللوحة: `:owner` و`:member` معرّفا موظفَي الاختبار. */
const PANEL_PAGES = [
  "/admin",
  "/admin/staff",
  "/admin/staff/new",
  "/admin/staff/:member",
  "/admin/staff/:owner",
  "/admin/audit",
  "/admin/audit?actor=provider",
  "/admin/account",
  "/admin/account?tab=sessions",
  "/admin/search",
  "/admin/search?q=orders",
  "/admin/no-such-page",
] as const;

/**
 * اختبار لكل صفحة ومظهر، لا اختبار واحد يمر عليها كلها: زحف واحد (نحو 30 فحص axe) كان وقته مجموعها، فيبلغ
 * حدّه على جهاز محمَّل. الدخول مرة لكل عامل، وكل اختبار يبدأ من حالته المحفوظة.
 */
test.describe("صفحات اللوحة بلا مخالفات وصول آلية", () => {
  let session: Awaited<ReturnType<BrowserContext["storageState"]>>;
  let ids: Readonly<Record<string, string>> = {};

  test.beforeAll(async ({ browser, baseURL }) => {
    const club = await newClub(db);
    const owner = await newStaff(db, club, { withTotp: true });
    const member = await newStaff(db, club, { role: "sales" });
    ids = { ":owner": owner.id, ":member": member.id };
    const context = await browser.newContext(baseURL === undefined ? {} : { baseURL });
    await signIn(await context.newPage(), owner);
    session = await context.storageState();
    await context.close();
  });

  for (const theme of THEMES) {
    test.describe(theme, () => {
      test.beforeEach(async ({ page, baseURL }) => {
        await page.context().addCookies(session.cookies);
        await page.context().addCookies([{ name: THEME_COOKIE, value: theme, url: baseURL ?? "" }]);
      });

      for (const route of PANEL_PAGES) {
        test(route, async ({ page }) => {
          const path = route.replace(/:\w+$/, (key) => ids[key] ?? key);
          await page.goto(path);
          // جلسة ضائعة تحوّل إلى صفحة الدخول، وهي سليمة: لا يُحسب فحصها فحصًا لهذه الصفحة
          await expect(page).toHaveURL(path);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await expectAccessible(page, `${theme} ${path}`);
        });
      }

      test("قائمة الحساب والدرج", async ({ page }) => {
        await expectMenusAccessible(page, theme);
      });

      test("لوحة الأوامر ثم الاختصارات", async ({ page }) => {
        await expectDialogsAccessible(page, theme);
      });
    });
  }
});

/** قائمة الحساب مفتوحة (فوق صفحة بلا محدِّد فترة تحتها)، والدرج مفتوحًا حيث يحل محل الشريط الجانبي. */
async function expectMenusAccessible(page: Page, theme: string): Promise<void> {
  await page.goto("/admin/account");
  await userMenu(page).click();
  await expectAccessible(page, `${theme} user menu`);
  await page.keyboard.press("Escape");
  const opener = page.getByRole("button", { name: TEXT.shell.openMenu });
  if (await opener.isVisible()) {
    await opener.click();
    await settledDialog(page, TEXT.nav.label);
    await expectAccessible(page, `${theme} drawer`);
    await page.keyboard.press("Escape");
  }
}

/** الحوار ظاهر وانتهت حركة ظهوره: الفحص أثناءها يقيس تباينًا عابرًا لا التباين النهائي. */
async function settledDialog(page: Page, name: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(dialog).toBeVisible();
  await dialog.evaluate((node) => Promise.all(node.getAnimations().map((a) => a.finished)));
  return dialog;
}

/** لوحة الأوامر، ثم Esc، ثم حوار الاختصارات بـ`?`. */
async function expectDialogsAccessible(page: Page, theme: string): Promise<void> {
  await page.goto("/admin");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+KeyK");
  const palette = await settledDialog(page, TEXT.shell.palette.title);
  await expectAccessible(page, `${theme} palette`);
  await page.keyboard.press("Escape");
  // `?` لا يعمل تحت حوار مفتوح (`shortcutFor`): لا يُضغط قبل أن تُغلق اللوحة
  await expect(palette).toBeHidden();
  await page.keyboard.press("Shift+Slash");
  await settledDialog(page, TEXT.shell.shortcuts.title);
  await expectAccessible(page, `${theme} shortcuts`);
}

test("لوحة المفاتيح: رابط التخطي أول عنصر في اللوحة ويصل إلى المحتوى", async ({ page }) => {
  const owner = await newStaff(db, await newClub(db), { withTotp: true });
  await signIn(page, owner);
  await page.goto("/admin/account");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: TEXT.skipToContent });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#admin-main$/);
});
