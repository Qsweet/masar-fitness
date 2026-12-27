import { oldestClubId, type Db } from "@masar/db";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { newStaff, signIn, TEXT } from "./admin-support";
import { ADMIN_PORT_OFFSET, INDEXABLE_PORT_OFFSET, ONLINE_PORT_OFFSET } from "./online-env";
import { testDb } from "./payments-support";
import {
  field,
  openSetting,
  publish,
  revertSetting,
  saveSetting,
  SETTINGS,
} from "./settings-support";

/**
 * إعلان منشور من اللوحة فوق واجهة الرئيسية على الهاتف: مهما طال لا يدفع زر الواجهة وسطر سعرها ولا «اكتشف المزيد»
 * تحت شريط التبويب. مشروع أخير: ينشر على نادي الموقع، ويعيد الإعداد في
 * `afterAll` ولو فشل الاختبار أو انتهت مهلته. ويقرأ الصفحة من ثلاثة خوادم: بشريط المعاينة، وبلا شريط المعاينة (الفهرسة مفتوحة)، وبتبويب يلا ستارت البارز.
 */
const SETTING = "site.announcement";
const PHONES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 412, height: 915 },
] as const;
const LENGTHS = [20, 60, 160];
const LONGEST = 160;
const SERVERS = [ADMIN_PORT_OFFSET, INDEXABLE_PORT_OFFSET, ONLINE_PORT_OFFSET];
const SAMPLE = {
  ar: "عرض جديد على جميع العضويات في النادي يستمر حتى نهاية الشهر ويشمل المسبح والحصص الجماعية ",
  en: "A new offer on all club memberships runs until the end of the month with the pool and classes ",
};
let db: Db;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function signInManager(page: Page): Promise<void> {
  const clubId = await oldestClubId(db);
  expect(clubId).not.toBeNull();
  await signIn(page, await newStaff(db, { id: clubId ?? "" }, { role: "manager", withTotp: true }));
}

function sample(locale: "ar" | "en", length: number): string {
  return SAMPLE[locale].repeat(3).slice(0, length).trim();
}

async function saveAnnouncement(page: Page, length: number): Promise<void> {
  await openSetting(page, SETTING);
  await field(page, "enabled").check();
  await field(page, "text.ar").fill(sample("ar", length));
  await field(page, "text.en").fill(sample("en", length));
  await field(page, "linkKind").selectOption("internal");
  await field(page, "linkPath").fill("/memberships");
  await field(page, "linkLabel.ar").fill("شاهد الاشتراكات");
  await field(page, "linkLabel.en").fill("See memberships");
  await saveSetting(page);
}

/** العنصر هو الأعلى عند مركزه: ظاهر في أول شاشة وقابل للمس بلا تمرير. */
function onTop(target: Locator): Promise<boolean> {
  return target.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return hit !== null && node.contains(hit);
  });
}

async function expectFirstScreen(page: Page, where: string, tightest: boolean): Promise<void> {
  await expect(page.getByTestId("announcement-bar"), where).toBeVisible();
  const hero = page.locator("#top");
  const more = hero.locator('a[href="#highlights"]');
  expect(await onTop(hero.locator('a[href="#plans"]')), `الفعل الأول ${where}`).toBe(true);
  expect(await onTop(hero.getByTestId("hero-price")), `سطر السعر ${where}`).toBe(true);
  expect(await onTop(hero.locator('a[href$="/trial"]')), `التجربة ${where}`).toBe(true);
  if (tightest) {
    // أطول إعلان على أقصر شاشة: الرابط وحده قد ينزل، وتصل إليه الصفحة بالتمرير
    await more.scrollIntoViewIfNeeded();
  }
  expect(await onTop(more), `اكتشف المزيد ${where}`).toBe(true);
}

async function checkServer(browser: Browser, origin: string, length: number): Promise<void> {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  for (const path of ["/", "/en"]) {
    for (const size of PHONES) {
      await page.setViewportSize(size);
      await page.goto(new URL(path, origin).toString());
      const where = `${origin}${path} ${String(size.width)}×${String(size.height)} (${String(length)})`;
      await expectFirstScreen(page, where, length === LONGEST && size.width === 320);
    }
  }
  await context.close();
}

/** يعيد الإعلان إلى افتراضيه وينشر، ومن أي حال توقف عندها الاختبار (قبل الحفظ، أو قبل النشر). */
async function restoreAnnouncement(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  await signInManager(page);
  await openSetting(page, SETTING);
  if ((await page.getByRole("button", { name: SETTINGS.form.revert }).count()) > 0) {
    await revertSetting(page, SETTING);
  }
  await page.goto("/admin/content/publish");
  if ((await page.getByRole("button", { name: TEXT.content.publish.submit }).count()) > 0) {
    await publish(page);
  }
  await page.close();
}

test.describe("والإعلان منشور", () => {
  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    await restoreAnnouncement(browser);
  });

  test("إعلان قصير ومتوسط وأطول مسموح: زر الواجهة وسعرها و«اكتشف المزيد» في أول شاشة على كل هاتف", async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    await signInManager(page);
    const base = new URL(page.url());
    const first = Number(base.port) - ADMIN_PORT_OFFSET;
    for (const length of LENGTHS) {
      await saveAnnouncement(page, length);
      await publish(page);
      for (const offset of SERVERS) {
        base.port = String(first + offset);
        await checkServer(browser, base.origin, length);
      }
    }
  });
});

test("بعد إعادة الإعلان إلى افتراضيه: لا شريط، والواجهة تملأ أول شاشة بالضبط", async ({ page }) => {
  for (const size of PHONES.slice(1)) {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(page.getByTestId("announcement-bar")).toHaveCount(0);
    const bottom = await page
      .locator("#top")
      .evaluate((node) => Math.round(node.getBoundingClientRect().bottom));
    expect(bottom).toBe(size.height);
  }
});
