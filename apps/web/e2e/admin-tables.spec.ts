import type { Db } from "@masar/db";
import { createAddon, insertRawOrder } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { fill } from "../src/i18n/fill";
import {
  orderUrl,
  SALES,
  seedLapsedOrder,
  seedPaidOrder,
  seedPendingOrder,
  seedPlan,
} from "./admin-sales-support";
import { settleAnimations, SHOT_DESKTOP, SHOT_HEIGHT } from "./admin-shots-support";
import { newClub, newStaff, signIn } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * جداول اللوحة بين الهاتف وسطح المكتب (ADMIN_PANEL_AUDIT، البند 7): الجدول الذي لا تسعه بطاقته يصير
 * صفوفًا بدل أن يُمرَّر أفقيًا، فلا عمود ولا فعل صف خارج البطاقة. العرض المتاح يتبع الشريط الجانبي
 * (يظهر من 1024)، فتُقاس الحاوية نفسها عند كل مقاس لا عرض الشاشة.
 */
const TABLET = 768;
const TABLET_WIDE = 900;
const SIDEBAR_FROM = 1024;
const LAPTOP = 1180;
const BELOW_DESKTOP = 1279;
const DESKTOP_FROM = 1280;
const MID_WIDTHS = [TABLET, TABLET_WIDE, SIDEBAR_FROM, LAPTOP, BELOW_DESKTOP] as const;
/** صفحة التفصيل من 1280 إلى 1440 بخطوة 10: عمودها أضيق من جدول الطلبات حتى نحو 1430. */
const DETAIL_STEP = 10;
const DETAIL_WIDTHS = Array.from(
  { length: (SHOT_DESKTOP - DESKTOP_FROM) / DETAIL_STEP + 1 },
  (_, index) => DESKTOP_FROM + index * DETAIL_STEP,
);
/** أضيق عرض مقبول لخلية الباقة (نحو ثلاث كلمات في السطر): دونه ينكسر الاسم كلمةً كلمة. */
const MIN_ITEM_WIDTH = 120;
const MINUTE_MS = 60_000;
/** عمر الطلب في الاختبار: وقته النسبي نص طويل («قبل 25 دقيقة») لا «الآن». */
const ORDER_AGE_MINUTES = 25;
const HOUR_MS = 3_600_000;
const ADDON_PRICE = 15_000;
const LONG_ITEM = "اشتراك الصالة الكاملة مع التدريب الشخصي والتغذية اثنا عشر شهرًا";

interface TableFit {
  readonly name: string;
  /** عرض محتوى حاوية الجدول ناقصًا عرضها الظاهر: موجب حين تُمرَّر أفقيًا. */
  readonly overflow: number;
  readonly rowDisplay: string;
}

interface PageFit {
  readonly documentOverflow: number;
  readonly tables: readonly TableFit[];
}

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function measure(page: Page, url: string, width: number): Promise<PageFit> {
  await page.setViewportSize({ width, height: SHOT_HEIGHT });
  await page.goto(url);
  await expect(page.locator("main table").first()).toBeVisible();
  await settleAnimations(page);
  return page.evaluate(() => {
    const root = document.documentElement;
    return {
      documentOverflow: root.scrollWidth - root.clientWidth,
      tables: [...document.querySelectorAll("main table")].map((table) => {
        const wrap = table.parentElement ?? table;
        const row = table.querySelector("tbody tr");
        return {
          name:
            table.getAttribute("data-testid") ?? table.querySelector("caption")?.textContent ?? "",
          overflow: wrap.scrollWidth - wrap.clientWidth,
          rowDisplay: row === null ? "" : getComputedStyle(row).display,
        };
      }),
    };
  });
}

test("لا جدول يُمرَّر أفقيًا داخل بطاقته بين 768 و1279", async ({ page }) => {
  test.skip(page.viewportSize()?.width !== SHOT_DESKTOP, "المقاسات يضبطها الاختبار: مشروع واحد");
  test.slow();
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const owner = await newStaff(db, club, { withTotp: true });
  await newStaff(db, club, { role: "sales" });
  await seedPendingOrder(db, plan, { name: "عبدالرحمن بن عبدالعزيز الشمري" });
  const paid = await seedPaidOrder(db, plan);
  await seedLapsedOrder(db, club, plan);
  await signIn(page, owner);
  const pages = [
    "/admin/sales/orders",
    "/admin/sales/abandoned",
    "/admin/sales/plans",
    "/admin/staff",
    "/admin/audit",
    orderUrl(paid),
    `/admin/sales/customers/${paid.customerId}`,
  ];
  for (const url of pages) {
    for (const width of MID_WIDTHS) {
      const fit = await measure(page, url, width);
      const where = `${url} عند ${String(width)}`;
      expect(fit.documentOverflow, `تمرير أفقي للصفحة: ${where}`).toBeLessThanOrEqual(0);
      for (const table of fit.tables) {
        expect(table.overflow, `الجدول ${table.name} يُمرَّر أفقيًا: ${where}`).toBeLessThanOrEqual(
          0,
        );
      }
    }
  }
});

test("أفعال صف السلة المتروكة ظاهرة بلا تمرير والشريط الجانبي ظاهر، والجدول جدول من 1280", async ({
  page,
}) => {
  test.skip(page.viewportSize()?.width !== SHOT_DESKTOP, "المقاسات يضبطها الاختبار: مشروع واحد");
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const owner = await newStaff(db, club, { withTotp: true });
  const pending = await seedPendingOrder(db, plan);
  await signIn(page, owner);
  const url = "/admin/sales/abandoned";
  const remind = page.getByRole("button", {
    name: fill(SALES.abandoned.remindLabel, { reference: pending.reference }),
  });

  const narrow = await measure(page, url, SIDEBAR_FROM);
  expect(narrow.tables.map((table) => table.rowDisplay)).toEqual(["grid"]);
  await expect(remind).toBeInViewport({ ratio: 1 });

  const desktop = await measure(page, url, DESKTOP_FROM);
  expect(desktop.tables.map((table) => table.rowDisplay)).toEqual(["table-row"]);
  expect(desktop.tables.map((table) => table.overflow)).toEqual([0]);
  await expect(remind).toBeInViewport({ ratio: 1 });
});

test("جدول طلبات صفحة العميل من 1280: لا تمرير داخل بطاقته، وكل أعمدته ظاهرة بتسمياتها", async ({
  page,
}) => {
  test.skip(page.viewportSize()?.width !== SHOT_DESKTOP, "المقاسات يضبطها الاختبار: مشروع واحد");
  test.slow();
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const owner = await newStaff(db, club, { withTotp: true });
  const paid = await seedPaidOrder(db, plan);
  const addon = await createAddon(db, club.id, plan.productId, { priceMinor: ADDON_PRICE });
  await insertRawOrder(db, {
    clubId: club.id,
    phone: paid.phone,
    lines: [{ product: plan, nameAr: LONG_ITEM }, { product: addon }],
    createdAt: new Date(Date.now() - ORDER_AGE_MINUTES * MINUTE_MS),
    expiresAt: new Date(Date.now() + HOUR_MS),
  });
  await signIn(page, owner);
  const url = `/admin/sales/customers/${paid.customerId}`;
  const orders = page.getByTestId("orders-table");
  const columns = SALES.orders.columns;
  for (const width of DETAIL_WIDTHS) {
    const fit = await measure(page, url, width);
    expect(fit.documentOverflow, `تمرير أفقي للصفحة عند ${String(width)}`).toBeLessThanOrEqual(0);
    for (const table of fit.tables) {
      expect(table.overflow, `${table.name} يُمرَّر عند ${String(width)}`).toBeLessThanOrEqual(0);
    }
    const row = orders.locator("tbody tr").filter({ hasText: LONG_ITEM });
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByText(LONG_ITEM), `الباقة عند ${String(width)}`).toBeInViewport();
    await expect(row.getByText(fill(SALES.orders.moreItems, { count: "1" }))).toBeInViewport();
    const item = await row.locator(`td[data-label="${columns.item}"]`).boundingBox();
    expect(item?.width ?? 0, `عرض خلية الباقة عند ${String(width)}`).toBeGreaterThanOrEqual(
      MIN_ITEM_WIDTH,
    );
    for (const label of [columns.item, columns.payment]) {
      const cell = orders.locator(`tbody td[data-label="${label}"]`).first();
      await expect(cell, `${label} عند ${String(width)}`).toBeVisible();
    }
  }
  const stacked = await measure(page, url, DESKTOP_FROM);
  const table = (fit: PageFit) => fit.tables.find((item) => item.name === "orders-table");
  expect(table(stacked)?.rowDisplay).toBe("block");
  const label = orders.locator(`tbody td[data-label="${columns.item}"]`).first();
  expect(await label.evaluate((cell) => getComputedStyle(cell, "::before").content)).toContain(
    columns.item,
  );
  expect(table(await measure(page, url, SHOT_DESKTOP))?.rowDisplay).toBe("table-row");
});
