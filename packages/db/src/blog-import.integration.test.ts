import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importLegacyArticles, legacyArticles } from "./blog-import";
import { createDb, findAdminArticle, listPublicArticles, saveBlogVersion, type Db } from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";
import { blogContent } from "./test-support/blog-fixtures";

/**
 * نقل المقالات الثلاث من الكود إلى القاعدة (القرار 124): مرة واحدة لكل مقال، بمعرّفاتها وتاريخها
 * الأصلي ومراجعها بترتيبها، مسودات بلا مراجع بشري، وما وُجد لا يُمس.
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

const SLUGS = [
  "choose-gym-membership-duration-buraidah",
  "how-much-exercise-per-week-who-guidelines",
  "training-while-fasting-ramadan-guide",
];

describe("استيراد المقالات القديمة", () => {
  it("الحمولة: المقالات الثلاث بمعرّفاتها كما كانت روابطها، بلا حقل حالة (الحالة يقررها الاستيراد)", () => {
    expect(legacyArticles().map((item) => item.slug)).toEqual(SLUGS);
    const raw = JSON.parse(
      readFileSync(new URL("./blog/legacy-articles.json", import.meta.url), "utf8"),
    ) as {
      articles: Record<string, unknown>[];
    };
    expect(raw.articles.every((item) => !Object.hasOwn(item, "status"))).toBe(true);
  });

  it("ينشئ الثلاث مسودات بنسخة أولى بتاريخ المسودة الأصلي ومراجعها بترتيبها", async () => {
    const outcome = await importLegacyArticles(db, clubId);
    expect(outcome).toEqual({ created: SLUGS, skipped: [] });
    const visible = await listPublicArticles(db, clubId, "visible");
    expect(visible.map((item) => item.slug)).toEqual(SLUGS);
    expect(await listPublicArticles(db, clubId, "published")).toEqual([]);
    for (const [index, item] of legacyArticles().entries()) {
      const record = visible[index];
      expect(record?.status).toBe("draft");
      expect(record?.version.seq).toBe(1);
      expect(record?.version.origin).toBe("import");
      expect(record?.version.locales).toEqual(["ar", "en"]);
      // منتصف ليل يوم المسودة بتوقيت الرياض
      expect(record?.version.createdAt.toISOString()).toBe(
        new Date(`${item.updatedOn}T00:00:00+03:00`).toISOString(),
      );
      expect(record?.version.doc).toEqual(item.doc);
      expect(record?.version.references.map((reference) => reference.url)).toEqual(
        item.references.map((reference) => reference.url),
      );
      expect(record?.version.references.every((reference) => reference.verifiedAt === null)).toBe(
        true,
      );
    }
  });

  it("التشغيل الثاني لا يغيّر شيئًا، ولا يكتب فوق مقال عُدّل", async () => {
    await importLegacyArticles(db, clubId);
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
    const again = await importLegacyArticles(db, clubId);
    expect(again.created).toEqual([]);
    expect([...again.skipped].sort()).toEqual(SLUGS);
    expect(await db.blogArticle.count({ where: { clubId } })).toBe(SLUGS.length);
    const after = await findAdminArticle(db, clubId, first?.id ?? "");
    expect(after?.current.seq).toBe(2);
  });

  it("كل مقال مستورد سطر تدقيق بالفاعل system", async () => {
    await importLegacyArticles(db, clubId);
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
    await importLegacyArticles(db, clubId);
    expect(await db.blogArticle.count({ where: { clubId: other } })).toBe(0);
  });
});
