import type { Db } from "@masar/db";
import { expect, test, type Page } from "@playwright/test";
import { expectNotice } from "./admin-catalog-support";
import {
  maskedEmail,
  ONLINE,
  PROGRAM_NAME,
  SCAN,
  seedCase,
  seedEnrollment,
  seedProgram,
  seedScan,
  storedAnswer,
  storedProfile,
  type SeededEnrollment,
} from "./admin-online-support";
import { expectNotFound, statValue } from "./admin-pages-support";
import { formAlert, newClub, newStaff, signIn, TEXT, type Club } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * صفحات يلا ستارت للموظفين في اللوحة: اللوحة والمشتركون والاستفسارات وقراءات القوام، برد المدرب وتوجيهه
 * (`server/admin/actions/online-support.ts`). الصفوف حقيقية: اشتراك مدفوع، وسؤال وملف مختومان بمفتاح
 * خادم الاختبار. الاستفسارات والقراءات بيانات صحية: لمن يملك `health.read` (المالك والمدير، القرار 159)
 * وكل فتح يكتب سطر قراءة؛ والمبيعات ترى اللوحة والمشتركين وحدهما؛ ومحرر المحتوى لمن ينشر.
 */
const ROUTES = {
  home: "/admin/online",
  enrollments: "/admin/online/enrollments",
  cases: "/admin/online/cases",
  scans: "/admin/online/scans",
  content: "/admin/online/content",
} as const;
const ERRORS = TEXT.errors;
const NOTICES = TEXT.notices;
const QUESTION = "هل أزيد وزن القرفصاء هذا الأسبوع؟";
const REPLY = "زد خمسة كيلوغرامات إن أتممت كل الجولات براحة.";
const COACH_NOTE = "ركّز على استقامة الكتفين قبل زيادة الحمل.";
const STAFF_NAME = {
  owner: "سالم الحربي",
  manager: "ريم القحطاني",
  sales: "نورة العتيبي",
  editor: "هند الزهراني",
} as const;
type Role = keyof typeof STAFF_NAME;
/** سطرا قراءة البيانات الصحية (`packages/db/src/staff/health-reads.ts`) بترتيب الفتح في الاختبار. */
const VIEWS = ["health_cases_viewed", "health_scans_viewed"];
const HEALTH_ROUTES = ["/admin/online/cases", "/admin/online/scans"];
const BLANK = "   ";

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

interface Seeded {
  readonly club: Club;
  readonly member: SeededEnrollment;
  readonly caseId: string;
}

/** نادٍ فيه برنامج واشتراك فعّال له سؤال مفتوح وقراءة قوام. */
async function seedClub(): Promise<Seeded> {
  const club = await newClub(db);
  const offer = await seedProgram(db, club);
  const member = await seedEnrollment(db, offer, "khalid@example.test");
  const caseId = await seedCase(db, member, QUESTION);
  await seedScan(db, member);
  return { club, member, caseId };
}

function auditActions(entityId: string): Promise<string[]> {
  return db.auditLog
    .findMany({ where: { entityId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })
    .then((rows) => rows.map((row) => row.action));
}

function healthReads(clubId: string) {
  return db.auditLog.findMany({
    where: { clubId, action: { in: VIEWS } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

async function signInAs(page: Page, club: Club, role: Role) {
  const staff = await newStaff(db, club, { role, withTotp: true, displayName: STAFF_NAME[role] });
  await signIn(page, staff);
  return staff;
}

test("المالك يرى اللوحة والمشتركين والاستفسار وقراءة القوام بصفوفها", async ({ page }) => {
  const { club, member } = await seedClub();
  const owner = await signInAs(page, club, "owner");
  const home = ONLINE.home;

  await page.goto(ROUTES.home);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(home.title);
  for (const label of [home.stats.offers, home.stats.active, home.stats.cases]) {
    await expect(statValue(page, home.statsLabel, label)).toHaveText("1");
  }
  await expect(statValue(page, home.statsLabel, home.stats.sets)).toHaveText("0");
  await page.getByRole("link", { name: home.sections.enrollments.title }).click();

  await expect(page).toHaveURL(new RegExp(`${ROUTES.enrollments}$`));
  const row = page.locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(maskedEmail(member.email));
  await expect(row).not.toContainText(member.email);
  await expect(row).toContainText(PROGRAM_NAME);
  await expect(row).toContainText(ONLINE.enrollments.surveyPending);

  await page.goto(ROUTES.cases);
  await expect(page.getByText(QUESTION)).toBeVisible();
  await expect(page.getByText(maskedEmail(member.email))).toBeVisible();
  await expect(page.getByLabel(ONLINE.cases.answer, { exact: true })).toHaveValue("");

  await page.goto(ROUTES.scans);
  const scans = ONLINE.scans;
  const stats = scans.statsLabel.replace("{program}", PROGRAM_NAME);
  await expect(statValue(page, stats, scans.stats.baseline)).toContainText(
    String(SCAN.baselineScore),
  );
  await expect(statValue(page, stats, scans.stats.latest)).toContainText(String(SCAN.latestScore));
  await expect(statValue(page, stats, scans.stats.priority)).toHaveText(SCAN.priority);
  await expect(statValue(page, stats, scans.stats.form)).toContainText(String(SCAN.formScore));
  await expect(page.getByText(scans.pending, { exact: true })).toBeVisible();

  // سطر قراءة لكل فتح: من قرأ وطلبات من قُرئت بياناتهم، بلا سؤال ولا نتيجة ولا بريد
  const views = await healthReads(club.id);
  expect(views.map((row) => row.action)).toEqual(VIEWS);
  expect(views.map((row) => row.entityType)).toEqual([
    "digital_support_case",
    "digital_enrollment",
  ]);
  for (const row of views) {
    expect(row.actor).toBe(`staff:${owner.id}`);
    expect(row.entityId).toBe(club.id);
    expect(row.data).toEqual({ count: 1, orderIds: member.orderId });
  }
});

test("الرد على استفسار: الفارغ يُرفض بسببه، والرد يُختم ويُحفظ ويظهر تنبيه النجاح", async ({
  page,
  browser,
}) => {
  const { club, caseId } = await seedClub();
  const owner = await signInAs(page, club, "owner");
  const text = ONLINE.cases;
  await page.goto(ROUTES.cases);

  await page.getByLabel(text.answer, { exact: true }).fill(BLANK);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(ERRORS["online.invalid_reply"]);
  expect(await db.digitalSupportCase.findUniqueOrThrow({ where: { id: caseId } })).toMatchObject({
    status: "open",
    answer: null,
  });

  await page.getByLabel(text.answer, { exact: true }).fill(REPLY);
  await page.getByLabel(text.status).selectOption({ label: text.statusOptions.closed });
  await page.getByRole("button", { name: text.submit }).click();
  await expect(page).toHaveURL(/done=online_case_replied$/);
  await expectNotice(page, NOTICES.online_case_replied);
  await expect(page.getByLabel(text.answer, { exact: true })).toHaveValue(REPLY);

  const saved = await db.digitalSupportCase.findUniqueOrThrow({ where: { id: caseId } });
  expect(saved.status).toBe("closed");
  expect(saved.resolvedAt).not.toBeNull();
  expect(saved.answer).not.toContain(REPLY);
  expect(await storedAnswer(db, caseId)).toBe(REPLY);
  expect(await auditActions(caseId)).toEqual(["online.case.replied"]);
  const audit = await db.auditLog.findFirstOrThrow({ where: { entityId: caseId } });
  expect(audit).toMatchObject({ actor: `staff:${owner.id}`, fromState: "open", toState: "closed" });

  // المدير يقرأ الرد المحفوظ في نموذجه؛ والمبيعات لا تفتح الصفحة (بيانات صحية)
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const managerPage = await context.newPage();
  await signInAs(managerPage, club, "manager");
  await managerPage.goto(ROUTES.cases);
  await expect(managerPage.getByLabel(text.answer, { exact: true })).toHaveValue(REPLY);
  await expect(managerPage.getByText(text.statuses.closed, { exact: true })).toBeVisible();
  await context.close();
});

test("توجيه المدرب على قراءة القوام: الفارغ يُرفض، والحفظ يكتب الملف المختوم دون محو غيره", async ({
  page,
  browser,
}) => {
  const { club, member } = await seedClub();
  await signInAs(page, club, "owner");
  const text = ONLINE.scans;
  await page.goto(ROUTES.scans);
  // الاسم الظاهر للمشترك ما في الحقل، ويبدأ بالاسم الافتراضي المنشور لا باسم حساب الموظف
  await expect(page.getByLabel(text.coachName, { exact: true })).toHaveValue(text.coachNameDefault);

  await page.getByLabel(text.note, { exact: true }).fill(BLANK);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(formAlert(page)).toHaveText(ERRORS["online.invalid_review"]);
  expect(await storedProfile(db, member.orderId)).not.toHaveProperty("coachScanReview");

  await page.getByLabel(text.note, { exact: true }).fill(COACH_NOTE);
  await page.getByRole("button", { name: text.submit }).click();
  await expect(page).toHaveURL(/done=online_scan_reviewed$/);
  await expectNotice(page, NOTICES.online_scan_reviewed);
  await expect(page.getByText(text.reviewed, { exact: true })).toBeVisible();
  await expect(page.getByLabel(text.note, { exact: true })).toHaveValue(COACH_NOTE);

  const profile = await storedProfile(db, member.orderId);
  expect(profile.coachScanReview).toMatchObject({
    noteAr: COACH_NOTE,
    reviewedByName: text.coachNameDefault,
  });
  expect(profile.goalId).toBe(SCAN.goal);
  expect(profile.bodyScanLatest).toMatchObject({ overallScore: SCAN.latestScore });
  const row = await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId: member.orderId } });
  expect(row.profileRevision).toBe(2);
  expect(await auditActions(member.orderId)).toContain("online.scan.reviewed");

  // المدير يرى التوجيه المحفوظ واسم المدرب المحفوظ معه في النموذج
  const context = await browser.newContext({ viewport: page.viewportSize() });
  const managerPage = await context.newPage();
  await signInAs(managerPage, club, "manager");
  await managerPage.goto(ROUTES.scans);
  await expect(managerPage.getByLabel(text.note, { exact: true })).toHaveValue(COACH_NOTE);
  await expect(managerPage.getByText(text.reviewed, { exact: true })).toBeVisible();
  await expect(managerPage.getByLabel(text.coachName, { exact: true })).toHaveValue(
    text.coachNameDefault,
  );
  await context.close();
});

test("المبيعات: اللوحة والمشتركون مفتوحان، والاستفسارات والقراءات 404 بلا سطر قراءة", async ({
  page,
}) => {
  const { club, member } = await seedClub();
  await signInAs(page, club, "sales");
  const home = ONLINE.home;

  await page.goto(ROUTES.home);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(home.title);
  await expect(statValue(page, home.statsLabel, home.stats.cases)).toHaveText("1");
  for (const path of HEALTH_ROUTES) {
    await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0);
  }
  await page.goto(ROUTES.enrollments);
  await expect(page.locator("tbody tr")).toContainText(maskedEmail(member.email));

  for (const path of HEALTH_ROUTES) {
    await expectNotFound(page, path);
    await expect(page.locator("body")).not.toContainText(QUESTION);
    await expect(page.locator("body")).not.toContainText(SCAN.priority);
  }
  expect(await healthReads(club.id)).toEqual([]);
});

test("المحرر لا يفتح شيئًا من يلا ستارت: كل مسار 404 بلا بيانات مشترك", async ({ page }) => {
  const { club, member } = await seedClub();
  await signInAs(page, club, "editor");
  for (const path of Object.values(ROUTES)) {
    await expectNotFound(page, path);
    await expect(page.locator("body")).not.toContainText(maskedEmail(member.email));
    await expect(page.locator("body")).not.toContainText(QUESTION);
  }
  expect(await healthReads(club.id)).toEqual([]);
});
