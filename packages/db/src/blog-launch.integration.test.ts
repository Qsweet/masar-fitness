import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importableArticles, importArticles } from "./blog-import";
import {
  archiveBlogArticle,
  createDb,
  findAdminArticle,
  listPublicArticles,
  publishUnreviewedArticle,
  requestRereview,
  restoreBlogArticle,
  saveBlogVersion,
  type Db,
} from "./index";
import { blogContent, createTestArticle } from "./test-support/blog-fixtures";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/** نشر دفعة الإطلاق بلا مراجعة (القرار 153): النسخة المستوردة كما هي، مرة واحدة، بلا سجل مراجعة. */
let db: Db;
let clubId: string;
let owner: TestStaff;
let articleId: string;

const FIRST = importableArticles().slice(0, 1);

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
  owner = await createTestStaff(db, clubId, { role: "owner" });
  await importArticles(db, clubId, FIRST);
  articleId = (await db.blogArticle.findFirstOrThrow({ where: { clubId } })).id;
});

async function article(id = articleId) {
  const found = await findAdminArticle(db, clubId, id);
  if (found === null) {
    throw new Error("المقال غير موجود");
  }
  return found;
}

function action(id = articleId) {
  return { clubId, staffId: owner.id, articleId: id, now: new Date() };
}

async function publish(id = articleId) {
  const { current } = await article(id);
  const result = await publishUnreviewedArticle(db, { ...action(id), versionId: current.id });
  return result.ok ? "published" : result.error.reason;
}

describe("نشر بلا مراجعة", () => {
  it("المستورد يُنشر ظاهرًا بلا مراجعة، والتدقيق يقول ذلك ومن فعله", async () => {
    expect(await publish()).toBe("published");
    const [shown] = await listPublicArticles(db, clubId, "published");
    expect(shown).toMatchObject({ id: articleId, showsPublished: true, review: null });
    expect(await db.articleReview.count({ where: { articleId } })).toBe(0);
    const log = await db.auditLog.findFirstOrThrow({
      where: { clubId, entityId: articleId, action: "blog_published" },
    });
    expect(log).toMatchObject({ fromState: "draft", toState: "published" });
    expect(log.data).toMatchObject({ unreviewed: true });
  });

  it("مرة واحدة: المنشور ثم المؤرشف المستعاد يلزمه مراجع", async () => {
    await publish();
    expect(await publish()).toBe("blog.publish.review_required");
    await archiveBlogArticle(db, action());
    await restoreBlogArticle(db, action());
    expect(await publish()).toBe("blog.publish.review_required");
  });

  it("نسخة محرَّرة أو مقال كُتب في اللوحة يلزمه مراجع", async () => {
    const { lockToken, topic } = await article();
    const saved = await saveBlogVersion(db, {
      ...action(),
      lockToken,
      topic,
      authorId: null,
      content: blogContent("عنوان معدّل"),
    });
    expect(saved.ok).toBe(true);
    expect(await publish()).toBe("blog.publish.review_required");
    const written = await createTestArticle(db, clubId, owner.id);
    expect(await publish(written)).toBe("blog.publish.review_required");
  });

  it("نسخة غير التي فُحصت تُرفض", async () => {
    const result = await publishUnreviewedArticle(db, { ...action(), versionId: clubId });
    expect(result.ok ? null : result.error.reason).toBe("blog.publish.version_changed");
  });

  it("يعود إلى المراجعة لاحقًا ويبقى ظاهرًا أثناءها", async () => {
    await publish();
    expect(await requestRereview(db, action())).toEqual({ ok: true, value: "in_review" });
    expect(await listPublicArticles(db, clubId, "published")).toHaveLength(1);
  });
});
