import { REMINDER_COOLDOWN_HOURS } from "../src/config/admin-abandoned";
import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { seedLapsedOrder, seedPendingOrder, seedPlan, SALES } from "./admin-sales-support";
import { ONLINE, seedCase, seedEnrollment, seedProgram, seedScan } from "./admin-online-support";
import { expectAccessible, expectPagesAccessible } from "./admin-pages-support";
import {
  PARTNER_PATHS,
  partnerValues,
  seedOffer,
  seedPartner,
  submitPartner,
} from "./admin-partners-support";
import { formAlert, newClub, newStaff, signIn } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * فحص WCAG 2.2 AA الآلي (axe) لصفحات «شركاء المتجر» و«السلال المتروكة» ويلا ستارت في اللوحة، في
 * المظهرين وبمقاسي المشروعين، بصفوف حقيقية وبالحالات التي لا تُفتح برابط (خطأ نموذج، نتيجة متابعة).
 */
const ABANDONED = "/admin/sales/abandoned";
const SALES_ONLINE_PATHS = ["/admin/online", "/admin/online/enrollments"];
const ONLINE_PATHS = [...SALES_ONLINE_PATHS, "/admin/online/cases", "/admin/online/scans"];

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test("شركاء المتجر بلا مخالفات وصول آلية في المظهرين", async ({ page }) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const partner = await seedPartner(db, club, owner);
  const offer = await seedOffer(db, partner, owner, { title: "خصم الوجبات", mode: "unique_code" });
  await seedOffer(db, partner, owner, { title: "قسيمة الفرع", mode: "qr_voucher" });
  await signIn(page, owner);
  const paths = [
    PARTNER_PATHS.list,
    `${PARTNER_PATHS.list}?done=partner_created`,
    `${PARTNER_PATHS.list}?done=partner_codes_imported&added=2&total=3`,
    PARTNER_PATHS.create,
    `${PARTNER_PATHS.offerCreate}?partner=${partner.id}`,
    `${PARTNER_PATHS.codes}?offer=${offer.id}`,
  ];
  await expectPagesAccessible(page, paths, async (theme) => {
    await page.goto(PARTNER_PATHS.create);
    await submitPartner(page, partnerValues({ commission: "150" }));
    await expect(formAlert(page)).toBeFocused();
    await expectAccessible(page, `${theme} partner error`);
  });
});

test("شركاء المتجر والسلال المتروكة فارغتين بلا مخالفات وصول", async ({ page }) => {
  const club = await newClub(db);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await expectPagesAccessible(page, [
    PARTNER_PATHS.list,
    PARTNER_PATHS.offerCreate,
    PARTNER_PATHS.codes,
    ABANDONED,
    ...ONLINE_PATHS,
  ]);
});

test("السلال المتروكة بلا مخالفات وصول آلية في المظهرين، ومعها نتيجة المتابعة", async ({
  page,
}) => {
  test.slow();
  const club = await newClub(db);
  const plan = await seedPlan(db, club);
  const pending = await seedPendingOrder(db, plan);
  await seedLapsedOrder(db, club, plan);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  const text = SALES.abandoned;
  const remind = text.remindLabel.replace("{reference}", pending.reference);
  // التذكير الثاني للطلب نفسه داخل مدة التهدئة لا يُرسل: المظهر الأول يفحص «أُرسل»، والثاني يفحص سبب المنع
  const outcomes = [
    text.outcomes.reminded,
    text.outcomes.reminded_recently.replace("{hours}", String(REMINDER_COOLDOWN_HOURS)),
  ];
  let attempt = 0;
  await expectPagesAccessible(page, [ABANDONED], async (theme) => {
    const expected = outcomes[Math.min(attempt, outcomes.length - 1)] ?? "";
    attempt += 1;
    await page.goto(ABANDONED);
    await page.getByRole("button", { name: remind }).click();
    await expect(page.getByText(expected)).toBeVisible();
    await expectAccessible(page, `${theme} abandoned outcome`);
  });
  expect(attempt).toBe(outcomes.length);
});

test("صفحات يلا ستارت للموظفين بلا مخالفات وصول آلية في المظهرين", async ({ page, browser }) => {
  test.slow();
  const club = await newClub(db);
  const program = await seedProgram(db, club);
  const member = await seedEnrollment(db, program, "khalid@example.test");
  await seedCase(db, member, "هل أزيد وزن القرفصاء هذا الأسبوع؟");
  await seedScan(db, member);
  await signIn(page, await newStaff(db, club, { withTotp: true }));
  await expectPagesAccessible(page, ONLINE_PATHS, async (theme) => {
    await page.goto("/admin/online/cases");
    await page.getByLabel(ONLINE.cases.answer, { exact: true }).fill("   ");
    await page.getByRole("button", { name: ONLINE.cases.submit }).click();
    await expect(formAlert(page)).toBeFocused();
    await expectAccessible(page, `${theme} case error`);
  });

  // ما يراه دور المبيعات: اللوحة بلا رابطي البيانات الصحية، والمشتركون، والشركاء بلا أزرار كتابة.
  // الاستفسارات والقراءات مغلقة عليه (`health.read`، القرار 159) فلا تُفحص باسمه
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const salesPage = await context.newPage();
  await signIn(salesPage, await newStaff(db, club, { role: "sales", withTotp: true }));
  await expectPagesAccessible(salesPage, [...SALES_ONLINE_PATHS, PARTNER_PATHS.list]);
  await context.close();
});
