import AxeBuilder from "@axe-core/playwright";
import type { Db } from "@masar/db";
import { importableArticles, importArticles } from "@masar/db/blog-import";
import { createTestPerson } from "@masar/db/test-support";
import { expect, test, type Page } from "@playwright/test";
import { expectNotice, field } from "./admin-catalog-support";
import { formAlert, newClub, newStaff, signIn, TEXT } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * المدونة في اللوحة (القرارات 121–126): مسودة ← مراجعة ← نشر بأيدي أشخاصها. المحرر يكتب، ولا يُنشر بلا
 * موافقة مراجع مسمّى مربوط بحسابه وبلا مرجع موثّق في موضوع صحي؛ والمحرر بلا صفة مراجع لا يوقّع.
 */
const blog = TEXT.blog;
const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

async function expectAccessible(page: Page, name: string): Promise<void> {
  // تبويب نصفه تحت الشريط العلوي الثابت يُقاس أصغر من حجمه: الفحص من أعلى الصفحة
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  expect(
    // العنصر مع القاعدة: اسم القاعدة وحده لا يدل على ما يُصلَح
    results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
    name,
  ).toEqual([]);
}

async function createDraft(page: Page, slug: string): Promise<string> {
  await page.goto("/admin/content/blog/new");
  await field(page, blog.create.slug).fill(slug);
  await field(page, blog.editor.title).fill("كم مرة أتمرن في الأسبوع؟");
  await field(page, blog.editor.description).fill("دليل قصير لعدد مرات التمرين في الأسبوع.");
  await field(page, blog.create.heading).fill("كم مرة يكفي؟");
  await field(page, blog.create.paragraph).fill("ثلاث مرات في الأسبوع بداية معقولة لأغلب الناس.");
  await page.getByRole("button", { name: blog.create.submit }).click();
  await expectNotice(page, TEXT.notices.blog_created);
  return new URL(page.url()).pathname;
}

async function completeDraft(page: Page, editor: string): Promise<void> {
  await field(page, blog.editor.summary).fill("ابدأ بثلاث مرات. ثم زد حين يثبت حضورك.");
  await field(page, blog.editor.takeaways).fill("ثلاث مرات بداية معقولة");
  await page.getByRole("button", { name: blog.editor.save }).click();
  await expectNotice(page, TEXT.notices.blog_saved);
  await page.goto(`${editor}/references`);
  await page.getByRole("button", { name: `+ ${blog.references.add}` }).click();
  const card = page.getByTestId("blog-reference");
  await card
    .getByLabel(blog.references.url)
    .fill("https://www.who.int/publications/i/item/9789240015128");
  await card.getByLabel(blog.references.titleField).fill("WHO guidelines on physical activity");
  await card.getByLabel(blog.references.publisherAr).fill("منظمة الصحة العالمية");
  await card.getByLabel(blog.references.publisherEn).fill("World Health Organization");
  await card.getByLabel(blog.references.year).fill("2020");
  await card.getByLabel(blog.references.lang).fill("en");
  await card.getByLabel(blog.references.accessed).fill("2026-11-25");
  await card.getByLabel(blog.references.excerpt).fill("150–300 minutes of moderate activity.");
  await page.getByRole("button", { name: blog.references.save }).click();
  await expectNotice(page, TEXT.notices.blog_references_saved);
}

test("مسودة ← مراجعة ← نشر: البوابة تمنع حتى يوافق المراجع المسمّى ويتحقق من المرجع", async ({
  page,
  browser,
}) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const reviewer = await newStaff(db, club, { role: "editor", withTotp: true });
  await createTestPerson(db, club.id, owner.id, {
    staffUserId: reviewer.id,
    name: { ar: "مراجع الاختبار", en: "" },
    role: { ar: "مدرب", en: "" },
  });
  await signIn(page, owner);
  const editor = await createDraft(page, `weekly-${String(Date.now())}`);
  await completeDraft(page, editor);

  await page.goto(`${editor}/status`);
  const blockers = page.getByTestId("blog-blockers");
  await expect(blockers).toContainText(blog.status.blockers.no_review);
  await expect(blockers).toContainText(blog.status.blockers.no_verified_reference);
  await page.getByRole("button", { name: blog.status.submit }).click();
  await expectNotice(page, TEXT.notices.blog_submitted);

  // المالك بلا حساب مربوط بمراجع: يرى المراجعة ولا يوقّعها
  await page.goto(`${editor}/review`);
  await expect(page.getByText(blog.review.notReviewer)).toBeVisible();
  await expect(page.getByTestId("review-form")).toHaveCount(0);

  const reviewerContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const reviewerPage = await reviewerContext.newPage();
  await signIn(reviewerPage, reviewer);
  await reviewerPage.goto(`${editor}/review`);
  await expect(reviewerPage.getByText("توقّع باسم: مراجع الاختبار")).toBeVisible();
  // لا قرار مختار مسبقًا: الإرسال بلا قرار خطأ بجانبه
  await expect(reviewerPage.getByRole("radio", { checked: true })).toHaveCount(0);
  await reviewerPage.getByRole("button", { name: blog.review.submit }).click();
  await expect(formAlert(reviewerPage)).toHaveText(TEXT.errors["form.fix_fields"]);
  await expect(reviewerPage.getByText(TEXT.errors["blog.review.decision_required"])).toBeVisible();
  await reviewerPage.getByRole("button", { name: blog.review.verify }).click();
  await expectNotice(reviewerPage, TEXT.notices.blog_reference_verified);
  for (const check of Object.values(blog.review.checks)) {
    await reviewerPage.getByLabel(check).check();
  }
  await reviewerPage.getByLabel(blog.review.decisions.approved).check();
  await reviewerPage.getByRole("button", { name: blog.review.submit }).click();
  await expectNotice(reviewerPage, TEXT.notices.blog_approved);
  await expectAccessible(reviewerPage, "المراجعة");
  await reviewerContext.close();

  await page.goto(`${editor}/status`);
  await expect(page.getByText(blog.status.ready)).toBeVisible();
  await page.getByRole("button", { name: blog.status.publish }).click();
  await expectNotice(page, TEXT.notices.blog_published);
  await page.goto("/admin/content/blog?status=published");
  await expect(
    page.getByTestId("blog-table").getByRole("link", { name: /كم مرة أتمرن/ }),
  ).toBeVisible();
});

test("المحرر: البنية بأزرار الإرسال، والكتلة الناقصة خطأ بجانبها، ولا نشر ولا أشخاص", async ({
  page,
}) => {
  const club = await newClub(db);
  const editorStaff = await newStaff(db, club, { role: "editor", withTotp: true });
  await signIn(page, editorStaff);
  const editor = await createDraft(page, `blocks-${String(Date.now())}`);
  await page.getByRole("button", { name: `+ ${blog.editor.kinds.faq}` }).click();
  await expect(page.getByTestId("blog-block")).toHaveCount(3);
  await page.getByRole("button", { name: blog.editor.save }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["form.fix_fields"]);
  await expect(page.getByText(TEXT.errors["blog.editor.block_invalid"])).toBeVisible();
  await page.getByRole("button", { name: blog.editor.remove }).last().click();
  await expect(page.getByTestId("blog-block")).toHaveCount(2);
  await expectAccessible(page, "المحرر");
  await page.goto(`${editor}/status`);
  await expect(page.getByRole("button", { name: blog.status.submit })).toBeVisible();
  await expect(page.getByRole("button", { name: blog.status.publish })).toHaveCount(0);
  expect((await page.request.get("/admin/content/people")).status()).toBe(404);
  expect((await page.request.get("/admin/content/generation")).status()).toBe(404);
});

test("توليد المقالات: غير مفعّل بلا مفتاح، والسقف 150 دولارًا، والمالك وحده يعدّله", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  await signIn(page, owner);
  await page.goto("/admin/content/generation");
  await expect(page.getByText(blog.generation.disabled)).toBeVisible();
  await expect(page.getByTestId("generation-spend")).toHaveText(
    "أُنفق $0.00 من $150.00، والباقي $150.00.",
  );
  await field(page, blog.generation.cap).fill("20000");
  await page.getByRole("button", { name: blog.generation.save }).click();
  await expect(page.getByText(TEXT.errors["blog.generation.cap_range"])).toBeVisible();
  await field(page, blog.generation.cap).fill("9000");
  await page.getByRole("button", { name: blog.generation.save }).click();
  await expectNotice(page, TEXT.notices.generation_saved);
  await expect(page.getByTestId("generation-spend")).toContainText("$90.00");
  await expectAccessible(page, "توليد المقالات");
});

test("قائمة المدونة على الهاتف: التبويبات تلتف بلا قص، والتاريخ أخف من العنوان", async ({
  page,
}) => {
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  await signIn(page, owner);
  await createDraft(page, `phone-${String(Date.now())}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/content/blog");
  const tabs = page.getByRole("navigation", { name: blog.tabs.label });
  const clipped = await tabs.evaluate((node) => node.scrollWidth - node.clientWidth);
  expect(clipped).toBeLessThanOrEqual(0);
  await expect(tabs.getByRole("link", { name: new RegExp(blog.tabs.archived) })).toBeInViewport();
  const row = page.getByTestId("blog-table").locator("tbody tr").first();
  const weight = (cell: string) =>
    row
      .locator(`td[data-slot="${cell}"]`)
      .evaluate((node) => Number(getComputedStyle(node).fontWeight));
  const title = await row
    .getByRole("link")
    .evaluate((node) => Number(getComputedStyle(node).fontWeight));
  expect(await weight("meta")).toBeLessThan(title);
});

test("دفعة الإطلاق: المالك ينشرها كلها بلا مراجعة بإقرار صريح، والمدير لا يصل إليها", async ({
  page,
  browser,
}) => {
  test.slow();
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  const manager = await newStaff(db, club, { role: "manager", withTotp: true });
  await importArticles(db, club.id);
  const total = importableArticles().length;

  const managerContext = await browser.newContext();
  const managerPage = await managerContext.newPage();
  await signIn(managerPage, manager);
  await managerPage.goto("/admin/content/blog");
  await expect(managerPage.getByRole("link", { name: blog.launch.open })).toHaveCount(0);
  await managerPage.goto("/admin/content/blog/launch");
  await expect(managerPage.getByRole("button", { name: blog.launch.submit })).toHaveCount(0);
  await managerContext.close();

  await signIn(page, owner);
  await page.goto("/admin/content/blog");
  await page.getByRole("link", { name: blog.launch.open }).click();
  await expect(page.locator('input[name="article"]:checked')).toHaveCount(total);
  await expectAccessible(page, "دفعة الإطلاق");
  await page.getByRole("button", { name: blog.launch.submit }).click();
  await expect(formAlert(page)).toHaveText(TEXT.errors["blog.launch.confirm_required"]);
  expect(await db.blogArticle.count({ where: { clubId: club.id, status: "published" } })).toBe(0);

  await page.getByLabel(blog.launch.confirm).check();
  await page.getByRole("button", { name: blog.launch.submit }).click();
  await expectNotice(page, TEXT.notices.blog_launch_published);
  expect(await db.blogArticle.count({ where: { clubId: club.id, status: "published" } })).toBe(
    total,
  );
  await expect(page.getByRole("link", { name: blog.launch.open })).toHaveCount(0);
});
