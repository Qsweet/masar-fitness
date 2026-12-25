import type { Db } from "@masar/db";
import { expect, test } from "@playwright/test";
import { seedContactLead, seedTrialLead } from "./admin-leads-support";
import { localMobile, maskOf, randomE164, SALES } from "./admin-sales-support";
import { newClub, newStaff, signIn, TEXT, withFreshIp, type Club } from "./admin-support";
import { testDb } from "./payments-support";

/** «طلبات الزوار» في اللوحة (القرار 162): قائمة مقنَّعة، بحث برمز التذكرة، وكشف صفًّا صفًّا بسطر تدقيق. */
const LEADS = "/admin/sales/leads";
const text = SALES.leads;
let db: Db;
let club: Club;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

test.beforeEach(async () => {
  club = await newClub(db);
});

function reveals() {
  return db.auditLog.findMany({ where: { clubId: club.id, action: "lead_phone_revealed" } });
}

test("القائمة تعرض الجوال مقنَّعًا، والبحث بالرمز يجد تذكرته وحدها", async ({ page }) => {
  const first = await seedTrialLead(db, club);
  const second = await seedTrialLead(db, club, "فهد القحطاني");
  await seedContactLead(db, club);
  const other = await seedTrialLead(db, await newClub(db), "عميل نادٍ آخر");
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(LEADS);
  const table = page.getByTestId("leads-table");
  await expect(table).toContainText(first.name);
  await expect(table).toContainText(maskOf(first.mobile));
  await expect(table).toContainText(first.code);
  await expect(table).toContainText("سارة الحربي");
  await expect(table).not.toContainText(other.name);
  const html = await page.content();
  for (const lead of [first, second, other]) {
    expect(html).not.toContain(lead.mobile.slice(4));
  }
  expect(
    await db.auditLog.count({ where: { clubId: club.id, action: "leads_viewed" } }),
  ).toBeGreaterThan(0);
  expect(await reveals()).toEqual([]);

  const search = page.getByRole("form", { name: text.search.legend });
  await search.getByRole("searchbox", { name: text.search.code }).fill(second.code.toLowerCase());
  await search.getByRole("button", { name: text.search.submit }).click();
  // الرمز يُقبل بأي حالة أحرف
  await expect(page).toHaveURL(new RegExp(`code=${second.code}`, "i"));
  await expect(table).toContainText(second.name);
  if (second.code !== first.code) {
    await expect(table).not.toContainText(first.name);
  }
  await page.goto(`${LEADS}?code=MSR-DAY-0000x`);
  await expect(page.getByText(text.empty.invalidCodeTitle)).toBeVisible();
});

test("الكشف صفًّا صفًّا: الرقم يظهر لصفه وحده وسطر تدقيق يسمّي الطلب", async ({
  page,
  browser,
}) => {
  const first = await seedTrialLead(db, club);
  const second = await seedTrialLead(db, club, "فهد القحطاني");
  const sales = await newStaff(db, club, { role: "sales", withTotp: true });
  await signIn(page, sales);
  await page.goto(LEADS);
  const submit = SALES.customers.reveal.submit;
  await expect(page.getByRole("button", { name: `${submit}: ${second.name}` })).toBeVisible();
  await page.getByRole("button", { name: `${submit}: ${first.name}` }).click();
  await expect(page.getByTestId("revealed-phone")).toHaveText(first.mobile);
  await expect(page.getByTestId("revealed-phone")).toHaveCount(1);
  expect(await page.content()).not.toContain(second.mobile.slice(4));
  expect(page.url()).not.toContain(first.mobile.slice(-8));
  const lines = await reveals();
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({
    actor: `staff:${sales.id}`,
    data: { leadId: first.id, kind: "trial" },
  });
  expect(JSON.stringify(lines)).not.toContain(first.mobile.slice(4));

  // السطر يظهر للمالك في سجل التدقيق باسمه العربي، وبلا الرقم
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const ownerPage = await context.newPage();
  await signIn(ownerPage, await newStaff(db, club, { withTotp: true }));
  // رابط الصف يجيب «من رأى رقم هذا الزائر» بلا استعلام يدوي
  await ownerPage.goto(LEADS);
  await ownerPage
    .getByRole("link", { name: text.revealLogFor.replace("{name}", first.name) })
    .click();
  await expect(ownerPage).toHaveURL(new RegExp(`/admin/audit\\?lead=${first.id}$`));
  await expect(ownerPage.getByTestId("audit-range")).toHaveText(/1 إلى 1 من 1/);
  await expect(ownerPage.getByTestId("audit-table")).toContainText(
    TEXT.audit.salesActions.lead_phone_revealed,
  );
  await ownerPage.goto("/admin/audit?entity=club");
  const audit = ownerPage.getByTestId("audit-table");
  await expect(audit).toContainText(TEXT.audit.salesActions.lead_phone_revealed);
  await expect(audit).toContainText(TEXT.audit.salesActions.leads_viewed);
  expect(await ownerPage.content()).not.toContain(first.mobile.slice(4));
  await context.close();
});

test("إلغاء التذكرة: للمالك بخانة تأكيد، يحذف الصف بسطر تدقيق، ولا يراه دور المبيعات", async ({
  page,
  browser,
}) => {
  const kept = await seedTrialLead(db, club);
  const removed = await seedTrialLead(db, club, "فهد القحطاني");
  await signIn(page, await newStaff(db, club, { role: "sales", withTotp: true }));
  await page.goto(LEADS);
  await expect(page.getByTestId("leads-table")).toContainText(removed.name);
  await expect(page.getByTestId("lead-reset")).toHaveCount(0);

  const context = await browser.newContext({ viewport: page.viewportSize() });
  const ownerPage = await context.newPage();
  const owner = await newStaff(db, club, { withTotp: true });
  await signIn(ownerPage, owner);
  await ownerPage.goto(LEADS);
  const table = ownerPage.getByTestId("leads-table");
  const row = table.locator("tr", { hasText: removed.name });
  const reset = row.getByTestId("lead-reset");
  await reset.getByText(text.reset.open, { exact: true }).click();
  await expect(reset).toContainText(text.reset.warning);
  const submit = reset.getByRole("button", { name: text.reset.submit });
  // بلا خانة التأكيد المتصفح لا يرسل: الصف باقٍ
  await submit.click();
  expect(await db.leadRequest.count({ where: { id: removed.id } })).toBe(1);
  await reset.getByLabel(text.reset.confirm.replace("{name}", removed.name)).check();
  await submit.click();
  await expect(table).not.toContainText(removed.name);
  await expect(table).toContainText(kept.name);
  expect(await db.leadRequest.count({ where: { id: removed.id } })).toBe(0);
  const lines = await db.auditLog.findMany({
    where: { clubId: club.id, action: "lead_trial_reset" },
  });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({
    actor: `staff:${owner.id}`,
    data: { leadId: removed.id, kind: "trial", numberMask: maskOf(removed.mobile) },
  });
  expect(JSON.stringify(lines)).not.toContain(removed.mobile.slice(4));
  expect(JSON.stringify(lines)).not.toContain(removed.name);
  await ownerPage.goto("/admin/audit?entity=club");
  await expect(ownerPage.getByTestId("audit-table")).toContainText(
    TEXT.audit.salesActions.lead_trial_reset,
  );
  await context.close();
});

test("دور بلا قراءة العملاء لا يفتح الصفحة ولا يراها في القائمة", async ({ page }) => {
  await seedTrialLead(db, club);
  await signIn(page, await newStaff(db, club, { role: "editor", withTotp: true }));
  const response = await page.goto(LEADS);
  expect(response?.status()).toBe(404);
  expect(await reveals()).toEqual([]);
});

test("نموذج التجربة العام: الصف يصل القاعدة برمزه وصلاحيته، والطلب الثاني يرجع التذكرة نفسها", async ({
  page,
}) => {
  await withFreshIp(page);
  const mobile = randomE164();
  const code = `MSR-DAY-${mobile.slice(-4)}`;
  const request = async (name: string) => {
    await page.goto("/trial");
    const form = page.locator("form");
    await form.getByLabel("الاسم الكامل").fill(name);
    await form.getByLabel("رقم الجوال (السعودية)").fill(localMobile(mobile));
    await form.getByRole("button", { name: /احجز تذكرة التجربة المجانية الآن/ }).click();
    await expect(page.getByRole("status").getByText(code, { exact: true })).toBeVisible();
    await expect(page.getByTestId("trial-valid-until")).toHaveText(/^صالحة حتى \d{1,2} .+ \d{4}/);
  };
  await request("زائر الاختبار");
  await expect(page.getByTestId("trial-existing")).toHaveCount(0);
  const rows = await db.leadRequest.findMany({ where: { mobile } });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: "trial", name: "زائر الاختبار", trialCode: code });
  const created = rows[0]?.createdAt.getTime() ?? 0;
  expect((rows[0]?.trialExpiresAt?.getTime() ?? 0) - created).toBe(7 * 86_400_000);

  await request("اسم آخر");
  await expect(page.getByTestId("trial-existing")).toContainText("مرة واحدة لكل رقم جوال");
  expect(await db.leadRequest.count({ where: { mobile } })).toBe(1);
});
