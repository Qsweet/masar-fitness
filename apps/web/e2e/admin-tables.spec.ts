import type { Db } from "@masar/db";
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
