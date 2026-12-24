import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importableArticles, importArticles, launchArticles, legacyArticles } from "./blog-import";
import {
  createDb,
  findAdminArticle,
  listPublicArticles,
  publishUnreviewedArticle,
  saveBlogVersion,
  type Db,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";
import { blogContent } from "./test-support/blog-fixtures";

/**
 * نقل المقالات الثلاث من الكود إلى القاعدة (القرار 124) ومعها حزمة الإطلاق (القرار 150): مرة واحدة لكل
 * مقال، بمعرّفاتها وتاريخها الأصلي ومراجعها بترتيبها، مسودات بلا مراجع بشري، وما وُجد لا يُمس.
 */
let db: Db;
let clubId: string;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

const LEGACY_SLUGS = [
  "choose-gym-membership-duration-buraidah",
  "how-much-exercise-per-week-who-guidelines",
  "training-while-fasting-ramadan-guide",
];
const ITEMS = importableArticles();
const SLUGS = ITEMS.map((item) => item.slug);
const SORTED = [...SLUGS].sort();

describe("استيراد المقالات", () => {
  it("الحمولة: المقالات الثلاث بمعرّفاتها كما كانت روابطها، بلا حقل حالة (الحالة يقررها الاستيراد)", () => {
    expect(legacyArticles().map((item) => item.slug)).toEqual(LEGACY_SLUGS);
    const raw = JSON.parse(
      readFileSync(new URL("./blog/legacy-articles.json", import.meta.url), "utf8"),
    ) as {
      articles: Record<string, unknown>[];
    };
    expect(raw.articles.every((item) => !Object.hasOwn(item, "status"))).toBe(true);
  });

  it("حزمة الإطلاق: عربية، وكل مرجع بعنوان https وتاريخ اطلاع", () => {
    const launch = launchArticles();
    expect(launch.map((item) => Object.keys(item.doc.translations))).toEqual(
      launch.map(() => ["ar"]),
    );
    for (const reference of launch.flatMap((item) => item.references)) {
      expect(reference.url).toMatch(/^https:\/\//u);
      expect(reference.accessedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    }
  });

  it("ينشئ كل مقال مسودة بنسخة أولى بتاريخ المسودة الأصلي ومراجعها بترتيبها", async () => {
    const outcome = await importArticles(db, clubId);
    expect(outcome).toEqual({ created: SLUGS, refreshed: [], skipped: [] });
    const visible = await listPublicArticles(db, clubId, "visible");
    expect(visible.map((item) => item.slug).sort()).toEqual(SORTED);
    expect(await listPublicArticles(db, clubId, "published")).toEqual([]);
    for (const item of ITEMS) {
      const record = visible.find((candidate) => candidate.slug === item.slug);
      expect(record?.status).toBe("draft");
      expect(record?.version.seq).toBe(1);
      expect(record?.version.origin).toBe("import");
      expect(record?.version.locales).toEqual(Object.keys(item.doc.translations));
      // منتصف ليل يوم المسودة بتوقيت الرياض
      expect(record?.version.createdAt.toISOString()).toBe(
        new Date(`${item.updatedOn}T00:00:00+03:00`).toISOString(),
      );
      expect(record?.version.doc).toEqual(item.doc);
      const references = record?.version.references ?? [];
      expect(references.map(({ url, excerpt }) => ({ url, excerpt }))).toEqual(
        item.references.map(({ url, excerpt }) => ({ url, excerpt })),
      );
      expect(references.every((reference) => reference.verifiedAt === null)).toBe(true);
    }
  });

  it("التشغيل الثاني لا يغيّر شيئًا، ولا يكتب فوق مقال عُدّل", async () => {
    await importArticles(db, clubId);
    const staff = await createTestStaff(db, clubId, { role: "manager" });
    const [first] = await listPublicArticles(db, clubId, "visible");
    const before = await findAdminArticle(db, clubId, first?.id ?? "");
    await saveBlogVersion(db, {
      clubId,
      staffId: staff.id,
      articleId: first?.id ?? "",
      lockToken: before?.lockToken ?? "",
      topic: "choosing",
      authorId: null,
      content: blogContent("عُدّل بعد الاستيراد"),
      now: new Date(),
    });
    const again = await importArticles(db, clubId);
    expect(again.created).toEqual([]);
    expect(again.refreshed).toEqual([]);
    expect([...again.skipped].sort()).toEqual(SORTED);
    expect(await db.blogArticle.count({ where: { clubId } })).toBe(SLUGS.length);
    const after = await findAdminArticle(db, clubId, first?.id ?? "");
    expect(after?.current.seq).toBe(2);
  });

  it("نص تغيّر في الحمولة: نسخة ثانية لمسودة لم تُمس، ولا شيء لمقال منشور", async () => {
    const [item, other] = ITEMS;
    if (item === undefined || other === undefined) {
      throw new Error("لا مقالات");
    }
    await importArticles(db, clubId, [item, other]);
    const { id, currentVersionId } = await db.blogArticle.findFirstOrThrow({
      where: { clubId, slug: other.slug },
    });
    const staff = await createTestStaff(db, clubId, { role: "owner" });
    await publishUnreviewedArticle(db, {
      clubId,
      staffId: staff.id,
      articleId: id,
      versionId: currentVersionId ?? "",
      now: new Date(),
    });
    const change = (source: typeof item) => ({ ...source, references: source.references.slice(1) });
    const again = await importArticles(db, clubId, [change(item), change(other)]);
    expect(again).toEqual({ created: [], refreshed: [item.slug], skipped: [other.slug] });
    const row = await db.blogArticle.findFirstOrThrow({ where: { clubId, slug: item.slug } });
    const after = await findAdminArticle(db, clubId, row.id);
    expect(after).toMatchObject({ status: "draft", current: { seq: 2, origin: "import" } });
    expect(after?.current.references).toHaveLength(item.references.length - 1);
    expect((await findAdminArticle(db, clubId, id))?.current.seq).toBe(1);
  });

  it("كل مقال مستورد سطر تدقيق بالفاعل system", async () => {
    await importArticles(db, clubId);
    const rows = await db.auditLog.findMany({
      where: { clubId, entityType: "blog_article" },
      select: { action: true, actor: true },
    });
    expect(rows).toHaveLength(SLUGS.length);
    expect(new Set(rows.map((row) => `${row.action}:${row.actor}`))).toEqual(
      new Set(["blog_article_imported:system"]),
    );
  });

  it("نادٍ آخر لا يتأثر", async () => {
    const other = await createTestClub(db);
    await importArticles(db, clubId);
    expect(await db.blogArticle.count({ where: { clubId: other } })).toBe(0);
  });
});
