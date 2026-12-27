import { randomUUID } from "node:crypto";
import { oldestClubId, type Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { COMPLAINT_ADMIN_ROUTES, complaintAdminPath } from "../src/config/admin-complaints";
import { ACCOUNT_PATH, COMPLAINT_ROUTES } from "../src/config/routes";
import { complaintsAr } from "../src/i18n/dictionaries/complaints-ar";
import { complaintsEn } from "../src/i18n/dictionaries/complaints-en";
import { expectNoAxeViolations } from "./admin-axe";
import { navLinks, newStaff, signIn, TEXT, withFreshIp } from "./admin-support";
import { randomMobile, testDb } from "./payments-support";

/**
 * الشكاوى (القرار 185) على الخادم الذي علمها فيه مفتوح، من الموقع إلى اللوحة، بمقاسي الهاتف وسطح المكتب.
 * نصوص فريدة لكل تشغيل، وما أُنشئ يُحذف في النهاية: القاعدة مشتركة بين الملفات.
 */
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;
const REFERENCE = /^CMP(-[0-9A-Z]{4}){3}$/;
const { complaints: DESK, notices } = TEXT;

let db: Db;
const marks: string[] = [];
const staffIds: string[] = [];

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.complaint.deleteMany({ where: { description: { in: marks } } });
  await db.staffUser.updateMany({ where: { id: { in: staffIds } }, data: { status: "disabled" } });
  await db.$disconnect();
});

interface Sent {
  readonly text: string;
  readonly mobile: string;
}

function newComplaint(): Sent {
  const text = `شكوى اختبار ${randomUUID()}`;
  marks.push(text);
  return { text, mobile: randomMobile() };
}

type Copy = typeof complaintsAr | typeof complaintsEn;

async function send(page: Page, copy: Copy, sent: Sent): Promise<string> {
  await page.getByLabel(copy.form.category).selectOption("coaches");
  await page.getByLabel(copy.form.description).fill(sent.text);
  await page.getByLabel(copy.form.name, { exact: true }).fill("عميل المتصفح");
  await page.getByLabel(copy.form.mobile).fill(sent.mobile);
  // بلوحة المفاتيح: بلا JavaScript لا يقيس Playwright ثبات الزر قبل نقره
  await page.getByLabel(copy.form.mobile).press("Enter");
  await expect(page.getByTestId("complaint-received")).toBeVisible();
  return page.getByTestId("complaint-reference").innerText();
}

async function track(page: Page, copy: Copy, reference: string, mobile: string): Promise<void> {
  await page.getByLabel(copy.track.reference).fill(reference);
  await page.getByLabel(copy.track.mobile).fill(mobile);
  await page.getByLabel(copy.track.mobile).press("Enter");
}

async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** مدير في نادي الموقع نفسه: الشكوى من الموقع تصل إلى أقدم نادٍ في القاعدة أيًا كان. */
async function siteManager() {
  const id = (await oldestClubId(db)) ?? "";
  const staff = await newStaff(db, { id }, { role: "manager", withTotp: true });
  staffIds.push(staff.id);
  return staff;
}

for (const viewport of SIZES) {
  test.describe(`بعرض ${String(viewport.width)}`, () => {
    test.use({ viewport });

    test("من التذييل إلى الرقم المرجعي والحالة، بلا وسم ولا قيمة في العنوان", async ({ page }) => {
      await withFreshIp(page);
      await page.goto(ACCOUNT_PATH);
      const link = page.getByRole("link", { name: complaintsAr.link });
      await expect(link).toHaveCount(2);
      await page.getByRole("contentinfo").getByRole("link", { name: complaintsAr.link }).click();
      await expect(page).toHaveURL(new RegExp(`${COMPLAINT_ROUTES.form}$`));
      await expect(page.getByTestId("complaint-privacy")).toContainText(
        complaintsAr.privacy.health,
      );
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "النموذج");

      await page.getByRole("button", { name: complaintsAr.form.submit }).click();
      const alert = page.getByRole("alert").filter({ hasText: complaintsAr.form.errorSummary });
      await expect(alert).toBeFocused();
      await expect(alert).toContainText(complaintsAr.errors.category_required);
      await expectNoAxeViolations(page, "أخطاء النموذج");

      const sent = newComplaint();
      const reference = await send(page, complaintsAr, sent);
      expect(reference).toMatch(REFERENCE);
      expect(page.url()).not.toContain(reference);
      await expectNoAxeViolations(page, "بعد الإرسال");

      await page.getByRole("link", { name: complaintsAr.done.track }).click();
      await track(page, complaintsAr, reference, randomMobile());
      await expect(page.getByText(complaintsAr.errors.not_found)).toBeVisible();
      await track(page, complaintsAr, reference.toLowerCase(), sent.mobile);
      const progress = page.getByTestId("complaint-progress");
      await expect(progress).toContainText(complaintsAr.statuses.new);
      await expect(progress).not.toContainText(complaintsAr.categories.coaches);
      expect(new URL(page.url()).search).toBe("");
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "المتابعة");
    });

    test("المدير يقرأ ويسجّل الرد ويغيّر الحالة، والعميل يرى الحالة الجديدة", async ({ page }) => {
      test.slow();
      await withFreshIp(page);
      await page.goto(`/en${COMPLAINT_ROUTES.form}`);
      const sent = newComplaint();
      const reference = await send(page, complaintsEn, sent);
      const { id } = await db.complaint.findUniqueOrThrow({ where: { reference } });

      await signIn(page, await siteManager());
      expect(await navLinks(page)).toContain(TEXT.nav.complaints);
      await page.goto(COMPLAINT_ADMIN_ROUTES.list);
      // العدّاد بجانب القسم: شكوى واحدة جديدة على الأقل (القاعدة مشتركة، فلا رقم ثابت)
      const opener = page.getByRole("button", { name: TEXT.shell.openMenu });
      if (await opener.isVisible()) {
        await opener.click();
      }
      const waiting = new RegExp(TEXT.shell.counts.complaints.replace("{count}", "[1-9][0-9]*"));
      await expect(page.getByText(waiting).filter({ visible: true }).first()).toBeAttached();
      await expectNoAxeViolations(page, "القائمة الجانبية");
      await page.goto(`${COMPLAINT_ADMIN_ROUTES.list}?ref=${reference}`);
      const table = page.getByTestId("complaints-table");
      await expect(table).toContainText(DESK.categories.coaches);
      await expect(table).not.toContainText(sent.text);
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "القائمة");

      await table.getByRole("link").first().click();
      await expect(page).toHaveURL(new RegExp(`${complaintAdminPath(id)}$`));
      await expect(page.getByTestId("complaint-text")).toHaveText(sent.text);
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "الشكوى");

      await page.getByRole("button", { name: DESK.forms.respondSubmit }).click();
      await expect(page.getByText(notices.complaint_responded)).toBeVisible();
      await page.getByLabel(DESK.forms.moveField).selectOption("in_review");
      await page.getByRole("button", { name: DESK.forms.moveSubmit }).click();
      await expect(page.getByText(notices.complaint_moved)).toBeVisible();
      await expect(page.getByLabel(DESK.forms.reasonField)).toHaveCount(0);
      await page.getByLabel(DESK.notes.field).fill("ملاحظة المتصفح");
      await page.getByRole("button", { name: DESK.notes.submit }).click();
      await expect(page.getByTestId("complaint-notes")).toContainText("ملاحظة المتصفح");

      await page.goto(COMPLAINT_ADMIN_ROUTES.summary);
      await expect(page.getByTestId("complaints-summary")).toContainText(DESK.categories.coaches);
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "الأعداد");

      await page.goto(`/en${COMPLAINT_ROUTES.status}`);
      await track(page, complaintsEn, reference, sent.mobile);
      await expect(page.getByTestId("complaint-progress")).toContainText(
        complaintsEn.statuses.in_review,
      );
      await expectNoAxeViolations(page, "المتابعة بالإنجليزية");
    });

    test("إغلاق بلا رد: يُطلب السبب ويبقى ما اختير، ثم تُعلَّم في قائمتها", async ({ page }) => {
      await withFreshIp(page);
      await page.goto(COMPLAINT_ROUTES.form);
      const reference = await send(page, complaintsAr, newComplaint());
      const { id } = await db.complaint.findUniqueOrThrow({ where: { reference } });
      await signIn(page, await siteManager());
      await page.goto(complaintAdminPath(id));
      const close = page.getByRole("button", { name: DESK.forms.moveSubmit });
      await page.getByLabel(DESK.forms.moveField).selectOption("closed");
      await close.click();
      await expect(page.getByText(TEXT.errors["complaint.reason_required"])).toBeVisible();
      await expect(page.getByLabel(DESK.forms.moveField)).toHaveValue("closed");
      await expectNoSidewaysScroll(page);
      await expectNoAxeViolations(page, "طلب السبب");
      await page.getByLabel(DESK.forms.reasonField).fill("رسالة مزعجة");
      await close.click();
      await expect(page.getByText(notices.complaint_moved)).toBeVisible();
      await expect(page.getByTestId("complaint-notes")).toContainText("رسالة مزعجة");
      await page.goto(`${COMPLAINT_ADMIN_ROUTES.list}?reply=unanswered&ref=${reference}`);
      await expect(page.getByTestId("complaints-table")).toContainText(DESK.unanswered);
    });
  });
}

test.describe("بلا JavaScript", () => {
  test.use({ javaScriptEnabled: false, viewport: SIZES[0] });

  test("الإرسال والمتابعة نموذجان عاديان، والحقل الخفي لا يُرى", async ({ page }) => {
    await withFreshIp(page);
    const response = await page.goto(COMPLAINT_ROUTES.form);
    expect(response?.headers()["cache-control"]).toContain("no-store");
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    await expect(page.getByRole("textbox", { name: complaintsAr.form.trap })).toHaveCount(0);

    await page.getByLabel(complaintsAr.form.category).selectOption("pool");
    await page.getByRole("button", { name: complaintsAr.form.submit }).press("Enter");
    await expect(page.getByText(complaintsAr.form.errorSummary)).toBeVisible();
    await expect(page.getByLabel(complaintsAr.form.category)).toHaveValue("pool");

    const sent = newComplaint();
    const reference = await send(page, complaintsAr, sent);
    await page.getByRole("link", { name: complaintsAr.done.track }).press("Enter");
    await track(page, complaintsAr, reference, sent.mobile);
    await expect(page.getByTestId("complaint-progress")).toContainText(complaintsAr.statuses.new);
    expect(new URL(page.url()).search).toBe("");
  });
});
