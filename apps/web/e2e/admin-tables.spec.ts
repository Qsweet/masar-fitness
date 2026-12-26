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
/** صفحة التفصيل من 1280 إلى 1600 بخطوة 10 ثم 1920: عمودها أضيق من جدول الطلبات حتى نحو 1526. */
const DETAIL_STEP = 10;
const DETAIL_TO = 1600;
const FULL_HD = 1920;
const DETAIL_WIDTHS = [
  ...Array.from(
    { length: (DETAIL_TO - DESKTOP_FROM) / DETAIL_STEP + 1 },
    (_, index) => DESKTOP_FROM + index * DETAIL_STEP,
  ),
  FULL_HD,
];
/** أدنى عرض لعمود الباقة في وضع الجدول: 10rem كما في customer-orders.module.css. */
const MIN_ITEM_WIDTH = 160;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** ثلاثة أعمار تنتج صيغ الوقت الثلاث: «قبل 25 دقيقة»، «قبل 5 ساعات»، وتاريخ مطلق (الأعرض). */
const ORDER_AGES_MS = [25 * MINUTE_MS, 5 * 3_600_000, 40 * DAY_MS] as const;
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

test("جدول طلبات صفحة العميل من 1280: لا تجاوز ولا عمود منسحق مهما كان النص، وكل الأعمدة ظاهرة", async ({
  page,
}) => {
  test.skip(page.viewportSize()?.width !== SHOT_DESKTOP, "المقاسات يضبطها الاختبار: مشروع واحد");
  test.slow();
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const owner = await newStaff(db, club, { withTotp: true });
  const paid = await seedPaidOrder(db, plan);
  const addon = await createAddon(db, club.id, plan.productId, { priceMinor: ADDON_PRICE });
  for (const age of ORDER_AGES_MS) {
    await insertRawOrder(db, {
      clubId: club.id,
      phone: paid.phone,
      lines: [{ product: plan, nameAr: LONG_ITEM }, { product: addon }],
      createdAt: new Date(Date.now() - age),
      expiresAt: new Date(Date.now() + HOUR_MS),
    });
  }
  await signIn(page, owner);
  const url = `/admin/sales/customers/${paid.customerId}`;
  const orders = page.getByTestId("orders-table");
  const columns = SALES.orders.columns;
  const rows = orders.locator("tbody tr").filter({ hasText: LONG_ITEM });
  const itemCells = rows.locator(`td[data-label="${columns.item}"]`);
  const modes = new Set<string>();
  for (const width of DETAIL_WIDTHS) {
    const fit = await measure(page, url, width);
    const where = `عند ${String(width)}`;
    expect(fit.documentOverflow, `تمرير أفقي للصفحة ${where}`).toBeLessThanOrEqual(0);
    for (const table of fit.tables) {
      expect(table.overflow, `${table.name} يُمرَّر ${where}`).toBeLessThanOrEqual(0);
      if (table.name === "orders-table") {
        modes.add(table.rowDisplay);
      }
    }
    await expect(rows).toHaveCount(ORDER_AGES_MS.length);
    const widths = await itemCells.evaluateAll((cells) =>
      cells.map((cell) => cell.getBoundingClientRect().width),
    );
    expect(Math.min(...widths), `عرض خلية الباقة ${where}`).toBeGreaterThanOrEqual(MIN_ITEM_WIDTH);
    await expect(rows.first().getByText(LONG_ITEM), `الباقة ${where}`).toBeVisible();
    await expect(
      rows.first().locator(`td[data-label="${columns.payment}"]`),
      `طريقة الدفع ${where}`,
    ).toBeVisible();
  }
  expect([...modes].sort()).toEqual(["block", "table-row"]);
  const stacked = await measure(page, url, DESKTOP_FROM);
  expect(stacked.tables.find((item) => item.name === "orders-table")?.rowDisplay).toBe("block");
  expect(
    await itemCells.first().evaluate((cell) => getComputedStyle(cell, "::before").content),
  ).toContain(columns.item);
  await expect(rows.first().getByText(fill(SALES.orders.moreItems, { count: "1" }))).toBeVisible();
});
