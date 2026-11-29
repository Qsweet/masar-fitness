import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, findAdminArticle, type Db } from "./index";
import { createTestArticle, createTestReviewer } from "./test-support/blog-fixtures";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/**
 * ثوابت المدونة في القاعدة (السدّ الأخير خلف المجال): النسخ لا تتغير، والمراجعات للإلحاق، ونص المرجع
 * ثابت وتحققه مرة واحدة، ولا حذف لمقال، والموافقة بالبنود الثلاثة.
 */
let db: Db;
let clubId: string;
let manager: TestStaff;
let articleId: string;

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
  manager = await createTestStaff(db, clubId, { role: "manager" });
  articleId = await createTestArticle(db, clubId, manager.id);
});

async function current() {
  const article = await findAdminArticle(db, clubId, articleId);
  if (article === null) {
    throw new Error("لا مقال");
  }
  return article.current;
}

describe("ثوابت المدونة في القاعدة", () => {
  it("النسخة لا تتغير ولا تُحذف، والمقال لا يُحذف", async () => {
    const version = await current();
    await expect(
      db.blogArticleVersion.update({ where: { id: version.id }, data: { seq: 9 } }),
    ).rejects.toThrow(/blog_version_immutable/);
    await expect(db.blogArticle.delete({ where: { id: articleId } })).rejects.toThrow(
      /blog_article_delete_forbidden/,
    );
  });

  it("نص المرجع ثابت، والتحقق يُسجَّل مرة ولا يُسحب، ولا حذف", async () => {
    const [reference] = (await current()).references;
    const id = reference?.id ?? "";
    await expect(
      db.blogReference.update({ where: { id }, data: { url: "https://example.com/other" } }),
    ).rejects.toThrow(/blog_reference_immutable/);
    await db.blogReference.update({
      where: { id },
      data: { verifiedAt: new Date(), verifiedBy: manager.id },
    });
    await expect(
      db.blogReference.update({ where: { id }, data: { verifiedAt: null, verifiedBy: null } }),
    ).rejects.toThrow(/blog_reference_immutable/);
    await expect(db.blogReference.delete({ where: { id } })).rejects.toThrow(
      /blog_reference_immutable/,
    );
  });

  it("الموافقة في القاعدة بالبنود الثلاثة، والمراجعة لا تُعدَّل", async () => {
    const reviewer = await createTestReviewer(db, clubId, manager.id);
    const version = await current();
    const base = {
      clubId,
      articleId,
      versionId: version.id,
      reviewerId: reviewer.personId,
      staffUserId: reviewer.staff.id,
      createdAt: new Date(),
    };
    await expect(
      db.articleReview.create({
        data: { ...base, decision: "approved", checks: ["sources_verified"] },
      }),
    ).rejects.toThrow(/article_reviews_decision_shape/);
    const review = await db.articleReview.create({
      data: {
        ...base,
        decision: "approved",
        checks: ["sources_verified", "claims_within_sources", "brand_voice"],
      },
    });
    await expect(
      db.articleReview.update({ where: { id: review.id }, data: { notes: "x" } }),
    ).rejects.toThrow(/article_review_append_only/);
  });

  it("المرجع https فقط", async () => {
    const version = await current();
    await expect(
      db.blogReference.create({
        data: {
          clubId,
          versionId: version.id,
          position: 2,
          url: "http://example.org/x",
          title: "t",
          publisherAr: "p",
          publisherEn: "p",
          year: 2020,
          accessedOn: new Date("2026-11-25"),
        },
      }),
    ).rejects.toThrow(/blog_references_url_https/);
  });

  it("الجداول التي للإلحاق لا تُفرَّغ", async () => {
    for (const table of [
      "blog_article_versions",
      "blog_references",
      "blog_version_media",
      "article_reviews",
    ]) {
      await expect(db.$executeRawUnsafe(`TRUNCATE ${table} CASCADE`), table).rejects.toThrow(
        /immutable|append_only/,
      );
    }
  });
});
