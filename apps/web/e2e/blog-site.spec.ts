import {
  archiveBlogArticle,
  createBlogArticle,
  findAdminArticle,
  findPerson,
  oldestClubId,
  publishBlogArticle,
  publishUnreviewedArticle,
  recordReview,
  submitForReview,
  updatePerson,
  verifyReference,
  type Db,
} from "@masar/db";
import { importableArticles, importArticles } from "@masar/db/blog-import";
import { createTestPerson, createTestStaff, personInput } from "@masar/db/test-support";
import { REVIEW_CHECKLIST } from "@masar/domain";
import { expect, test, type Page } from "@playwright/test";
import { testDb } from "./payments-support";

/**
 * المدونة من القاعدة على نادي الموقع نفسه (القرارات 121–124): مشروع أخير بالتتابع. صفحة الشخص 404 حتى يكون
 * نشطًا موافقًا، والمقال المنشور ببوابته يظهر باسم مراجعه رابطًا إلى صفحته وفي بياناته وخريطته وخلاصته،
 * والأرشفة تخفيه. يُعاد كل شيء مخفيًا في آخره (لا حذف: المقال مؤرشف والشخص معطَّل).
 */
test.describe.configure({ mode: "serial" });

const STAMP = String(Date.now());
const PERSON_SLUG = `coach-e2e-${STAMP}`;
const ARTICLE_SLUG = `weekly-training-${STAMP}`;
const NOW = () => new Date();

let db: Db;
let clubId: string;
let managerId: string;
let reviewerStaffId: string;
let personId: string;
let articleId: string;

const DOC = {
  translations: {
    ar: {
      title: "كم مرة أتمرن في الأسبوع؟",
      description: "دليل قصير لعدد مرات التمرين في الأسبوع.",
      summary: "ابدأ بثلاث مرات في الأسبوع. ثم زد حين يثبت حضورك.",
      keyTakeaways: ["ثلاث مرات بداية معقولة"],
      sections: [
        {
          id: "how-often",
          heading: "كم مرة يكفي؟",
          blocks: [
            {
              type: "paragraph",
              segments: [{ type: "text", text: "ثلاث مرات بداية معقولة. [1]" }],
            },
            { type: "faq", question: "هل أتمرن يوميًا؟", answer: "ليس شرطًا في البداية." },
          ],
        },
      ],
    },
  },
};

const REFERENCE = {
  url: "https://www.who.int/publications/i/item/9789240015128",
  title: "WHO guidelines on physical activity and sedentary behaviour",
  publisher: { ar: "World Health Organization", en: "World Health Organization" },
  year: 2020,
  lang: "en",
  accessedOn: "2026-11-25",
  excerpt: "150–300 minutes of moderate-intensity aerobic physical activity.",
};

test.beforeAll(async () => {
  db = testDb();
  clubId = (await oldestClubId(db)) ?? "";
  managerId = (await createTestStaff(db, clubId, { role: "manager" })).id;
  reviewerStaffId = (await createTestStaff(db, clubId, { role: "editor" })).id;
  personId = await createTestPerson(db, clubId, managerId, {
    slug: PERSON_SLUG,
    active: false,
    consent: false,
    staffUserId: reviewerStaffId,
  });
});

test.afterAll(async () => {
  await db.$disconnect();
});

/** لقطة الصفحة العامة بمقاسي المراجعة (390 و1440)، بلا تمرير أفقي، في screens/blog. */
async function shootPublic(page: Page, name: string): Promise<void> {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${name} ${String(width)}`).toBeLessThanOrEqual(0);
    await page.screenshot({
      path: `screens/blog/public-${name}-${String(width)}.png`,
      fullPage: true,
    });
  }
}

async function setPublic(
  on: boolean,
  changes: Parameters<typeof personInput>[0] = {},
): Promise<void> {
  const person = await findPerson(db, clubId, personId);
  const saved = await updatePerson(db, {
    clubId,
    staffId: managerId,
    id: personId,
    lockToken: person?.lockToken ?? "",
    person: personInput({
      slug: PERSON_SLUG,
      staffUserId: reviewerStaffId,
      active: on,
      consent: on,
      ...changes,
    }),
    now: NOW(),
  });
  expect(saved.ok).toBe(true);
}

test("صفحة الشخص مخفية حتى يكون نشطًا موافقًا، ثم ProfilePage بـPerson", async ({
  page,
  request,
}) => {
  expect((await request.get(`/team/${PERSON_SLUG}`)).status()).toBe(404);
  await setPublic(true);
  const response = await page.goto(`/team/${PERSON_SLUG}`);
  expect(response?.status()).toBe(200);
  await expect(page.locator("h1")).toHaveText("مراجع الاختبار");
  const data = await page.locator('script[type="application/ld+json"]').textContent();
  expect(data).toContain('"@type":"ProfilePage"');
  expect(data).toContain(`/team/${PERSON_SLUG}#person"`);
  await shootPublic(page, "person");
  expect((await request.get(`/en/team/${PERSON_SLUG}`)).status()).toBe(200);
});

/** مقال صحي ببوابته كاملة: مسودة ← تحقق المراجع من المرجع ← موافقته ← نشر النسخة المفحوصة. */
async function publishThroughGate(): Promise<void> {
  const created = await createBlogArticle(db, {
    clubId,
    staffId: managerId,
    slug: ARTICLE_SLUG,
    topic: "training",
    authorId: null,
    content: {
      doc: DOC,
      locales: ["ar"],
      coverAssetId: null,
      mediaIds: [],
      references: [REFERENCE],
    },
    now: NOW(),
  });
  articleId = created.ok ? created.value : "";
  const draft = await findAdminArticle(db, clubId, articleId);
  if (draft === null) {
    throw new Error("لا مقال");
  }
  const action = { clubId, articleId, now: NOW() };
  await submitForReview(db, { ...action, staffId: managerId, lockToken: draft.lockToken });
  await verifyReference(db, {
    ...action,
    staffId: reviewerStaffId,
    referenceId: draft.current.references[0]?.id ?? "",
  });
  await recordReview(db, {
    ...action,
    staffId: reviewerStaffId,
    versionId: draft.current.id,
    decision: "approved",
    checks: REVIEW_CHECKLIST,
    notes: "",
  });
  const published = await publishBlogArticle(db, {
    ...action,
    staffId: managerId,
    versionId: draft.current.id,
  });
  expect(published.ok).toBe(true);
}

test("المنشور ببوابته يظهر باسم مراجعه رابطًا إلى صفحته، وفي الخريطة والخلاصة", async ({
  page,
  request,
}) => {
  await publishThroughGate();

  await page.goto(`/blog/${ARTICLE_SLUG}`);
  await expect(page.getByRole("note").filter({ hasText: "مسودة" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "مراجع الاختبار" })).toHaveAttribute(
    "href",
    `/team/${PERSON_SLUG}`,
  );
  const graph = await page.locator('script[type="application/ld+json"]').textContent();
  expect(graph).toMatch(
    new RegExp(`"reviewedBy":\\{"@type":"Person","@id":"[^"]+/team/${PERSON_SLUG}#person"`),
  );
  await shootPublic(page, "article");
  const sitemap = await (await request.get("/sitemaps/blog.xml")).text();
  expect(sitemap).toContain(`/blog/${ARTICLE_SLUG}</loc>`);
  expect(sitemap).toContain(`/team/${PERSON_SLUG}</loc>`);
  expect(await (await request.get("/blog/feed.xml")).text()).toContain(ARTICLE_SLUG);
});

test("مراجع بلا مؤهل: سطره بلا فراغ بين شرطتين", async ({ page }) => {
  await setPublic(true, { credentials: { ar: "", en: "" } });
  await page.goto(`/blog/${ARTICLE_SLUG}`);
  const line = page.locator("p").filter({ hasText: "راجعه:" });
  await expect(line).toHaveText(/^راجعه: مراجع الاختبار — [^—]+$/u);
});

test("مقال إطلاق منشور بلا مراجعة: يظهر بلا سطر مراجع ولا بيانات مراجعة", async ({
  page,
  request,
}) => {
  const [source] = importableArticles();
  if (source === undefined) {
    throw new Error("لا مقالات");
  }
  const slug = `launch-${STAMP}`;
  await importArticles(db, clubId, [{ ...source, slug }]);
  const { id } = await db.blogArticle.findFirstOrThrow({ where: { clubId, slug } });
  const record = await findAdminArticle(db, clubId, id);
  const action = { clubId, staffId: managerId, articleId: id, now: NOW() };
  const published = await publishUnreviewedArticle(db, {
    ...action,
    versionId: record?.current.id ?? "",
  });
  expect(published.ok).toBe(true);
  try {
    expect((await page.goto(`/blog/${slug}`))?.status()).toBe(200);
    await expect(page.locator("main")).not.toContainText("راجعه");
    await expect(page.getByRole("note").filter({ hasText: "مسودة" })).toHaveCount(0);
    const graph = await page.locator('script[type="application/ld+json"]').textContent();
    expect(graph).toContain('"@type":"BlogPosting"');
    expect(graph).not.toMatch(/reviewedBy|lastReviewed/u);
    expect(await (await request.get("/sitemaps/blog.xml")).text()).toContain(`/blog/${slug}</loc>`);
  } finally {
    await archiveBlogArticle(db, { ...action, now: NOW() });
  }
});

test("الأرشفة تخفي المقال، وتعطيل الشخص يخفي صفحته", async ({ request }) => {
  await archiveBlogArticle(db, { clubId, staffId: managerId, articleId, now: NOW() });
  expect((await request.get(`/blog/${ARTICLE_SLUG}`)).status()).toBe(404);
  await setPublic(false);
  expect((await request.get(`/team/${PERSON_SLUG}`)).status()).toBe(404);
  expect(await (await request.get("/sitemaps/blog.xml")).text()).not.toContain(PERSON_SLUG);
});
