import {
  createBlogArticle,
  findAdminArticle,
  submitForReview,
  verifyReference,
  type Db,
} from "@masar/db";
import { createTestPerson } from "@masar/db/test-support";
import { test, type Page } from "@playwright/test";
import { shot, SHOT_DESKTOP, SHOT_HEIGHT, watchProblems } from "./admin-shots-support";
import { newClub, newStaff, setTheme, signIn } from "./admin-support";
import { testDb } from "./payments-support";

/**
 * لقطات المدونة في اللوحة للمراجعة البصرية (القرار 121): القائمة، والمحرر، وشاشة المراجعة، والأشخاص،
 * بالمظهر الداكن على 1440 و390، والفاتح على 390. تفشل عند تمرير أفقي (`shot`). في screens/admin.
 */
const PHONE = 390;
const SCENES = [
  { theme: "dark", width: SHOT_DESKTOP },
  { theme: "dark", width: PHONE },
  { theme: "light", width: PHONE },
] as const;

let db: Db;

test.beforeAll(() => {
  db = testDb();
});

test.afterAll(async () => {
  await db.$disconnect();
});

const DOC = {
  translations: {
    ar: {
      title: "التمرين في رمضان: متى تتمرن وكيف تحافظ على لياقتك",
      description: "متى تتمرن صائمًا، وكيف تشرب وتأكل حول التمرين.",
      summary: "أغلب الأصحاء يستطيعون التمرين في رمضان. اختر وقتًا قريبًا من الإفطار وخفف الشدة.",
      keyTakeaways: ["التمرين قبل الإفطار بساعة أو بعده بساعتين", "اشرب الماء على دفعات"],
      sections: [
        {
          id: "when",
          heading: "متى أتمرن في رمضان؟",
          blocks: [
            {
              type: "paragraph",
              segments: [
                { type: "text", text: "الوقت الأنسب قبل الإفطار بقليل أو بعده بساعتين. " },
                { type: "link", text: "قارن الاشتراكات", href: "/memberships" },
              ],
            },
            { type: "quote", text: "Maintain hydration during non-fasting hours.", cite: "WHO" },
            { type: "faq", question: "هل أتمرن صائمًا؟", answer: "نعم بشدة خفيفة إلى متوسطة." },
          ],
        },
      ],
    },
  },
};

const REFERENCES = [
  {
    url: "https://www.who.int/publications/i/item/9789240015128",
    title: "WHO guidelines on physical activity and sedentary behaviour",
    publisher: { ar: "منظمة الصحة العالمية", en: "World Health Organization" },
    year: 2020,
    lang: "en",
    accessedOn: "2026-11-25",
    excerpt: "150–300 minutes of moderate-intensity aerobic physical activity.",
  },
  {
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/",
    title: "WHO 2020 guidelines on physical activity — Bull FC et al.",
    publisher: {
      ar: "British Journal of Sports Medicine",
      en: "British Journal of Sports Medicine",
    },
    year: 2020,
    lang: "en",
    accessedOn: "2026-11-25",
    excerpt: "",
  },
];

async function shoot(page: Page, name: string, path: string): Promise<void> {
  for (const scene of SCENES) {
    await setTheme(page, scene.theme);
    await page.setViewportSize({ width: scene.width, height: SHOT_HEIGHT });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await shot(page, `blog-${name}-${scene.theme}`);
  }
}

test("لقطات المدونة في اللوحة", async ({ page, browser }) => {
  test.slow();
  const problems = watchProblems(page);
  const club = await newClub(db);
  const owner = await newStaff(db, club, { withTotp: true });
  // المراجع حساب آخر يربطه المالك (لا يربط أحد شخصًا بحسابه، القرار 128)
  const reviewer = await newStaff(db, club, { role: "editor", withTotp: true });
  await createTestPerson(db, club.id, owner.id, {
    staffUserId: reviewer.id,
    name: { ar: "مراجع الاختبار", en: "" },
    role: { ar: "مدرب", en: "" },
  });
  const created = await createBlogArticle(db, {
    clubId: club.id,
    staffId: owner.id,
    slug: `ramadan-${String(Date.now())}`,
    topic: "training",
    authorId: null,
    content: {
      doc: DOC,
      locales: ["ar"],
      coverAssetId: null,
      mediaIds: [],
      references: REFERENCES,
    },
    now: new Date(),
  });
  const id = created.ok ? created.value : "";
  const article = await findAdminArticle(db, club.id, id);
  const action = { clubId: club.id, staffId: owner.id, articleId: id, now: new Date() };
  await submitForReview(db, { ...action, lockToken: article?.lockToken ?? "" });
  await verifyReference(db, {
    ...action,
    staffId: reviewer.id,
    referenceId: article?.current.references[0]?.id ?? "",
  });
  await signIn(page, owner);
  await shoot(page, "list", "/admin/content/blog");
  await shoot(page, "editor", `/admin/content/blog/${id}`);
  await shoot(page, "status", `/admin/content/blog/${id}/status`);
  await shoot(page, "people", "/admin/content/people");
  await shoot(page, "generation", "/admin/content/generation");
  const context = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const reviewerPage = await context.newPage();
  problems.push(...watchProblems(reviewerPage));
  await signIn(reviewerPage, reviewer);
  await shoot(reviewerPage, "review", `/admin/content/blog/${id}/review`);
  await context.close();
  test.expect(problems).toEqual([]);
});
