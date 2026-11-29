import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  BlogPublishRefused,
  createDb,
  findAdminArticle,
  listPublicArticles,
  publishBlogArticle,
  recordReview,
  saveBlogVersion,
  submitForReview,
  updatePerson,
  verifyReference,
  type Db,
} from "./index";
import { REVIEW_CHECKLIST } from "@masar/domain";
import {
  blogContent,
  createTestArticle,
  createTestReviewer,
  personInput,
} from "./test-support/blog-fixtures";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/**
 * بوابة النشر على الخادم (القرار 122): لا نشر بلا موافقة مراجع مسمّى نشط موافق على النسخة نفسها، ولا
 * موضوع صحي بلا مرجع موثّق. الموافقة لا تُسجَّل إلا من الحساب المربوط بالمراجع.
 */
let db: Db;
let clubId: string;
let manager: TestStaff;
let reviewer: { staff: TestStaff; personId: string };
let articleId: string;

const now = () => new Date();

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
  reviewer = await createTestReviewer(db, clubId, manager.id);
  articleId = await createTestArticle(db, clubId, manager.id);
});

async function article() {
  const found = await findAdminArticle(db, clubId, articleId);
  if (found === null) {
    throw new Error("المقال غير موجود");
  }
  return found;
}

async function submit() {
  const { lockToken } = await article();
  const submitted = await submitForReview(db, {
    clubId,
    staffId: manager.id,
    articleId,
    lockToken,
    now: now(),
  });
  expect(submitted).toEqual({ ok: true, value: "in_review" });
}

async function approve(staffId = reviewer.staff.id) {
  const { current } = await article();
  return recordReview(db, {
    clubId,
    staffId,
    articleId,
    versionId: current.id,
    decision: "approved",
    checks: REVIEW_CHECKLIST,
    notes: "",
    now: now(),
  });
}

async function publish() {
  const { current } = await article();
  return publishBlogArticle(db, {
    clubId,
    staffId: manager.id,
    articleId,
    versionId: current.id,
    now: now(),
  });
}

function blockersOf(result: Awaited<ReturnType<typeof publishBlogArticle>>) {
  return !result.ok && result.error instanceof BlogPublishRefused ? result.error.blockers : [];
}

async function verifyFirstReference() {
  const { current } = await article();
  const reference = current.references[0];
  const verified = await verifyReference(db, {
    clubId,
    staffId: reviewer.staff.id,
    articleId,
    referenceId: reference?.id ?? "",
    now: now(),
  });
  expect(verified.ok).toBe(true);
}

describe("بوابة نشر المقال", () => {
  it("مسودة بلا مراجعة لا تُنشر", async () => {
    expect(blockersOf(await publish())).toEqual([
      "not_approved",
      "no_review",
      "no_verified_reference",
    ]);
  });

  it("الموافقة لا تُسجَّل من حساب غير مربوط بمراجع (ولو مديرًا)", async () => {
    await submit();
    const refused = await approve(manager.id);
    expect(refused.ok ? null : refused.error.reason).toBe("blog.review.not_a_reviewer");
  });

  it("مراجع معطَّل أو بلا موافقة على النشر لا يوقّع", async () => {
    await submit();
    const person = await db.person.findUniqueOrThrow({ where: { id: reviewer.personId } });
    const input = personInput({
      slug: person.slug,
      staffUserId: reviewer.staff.id,
      consent: false,
    });
    const updated = await updatePerson(db, {
      clubId,
      staffId: manager.id,
      id: reviewer.personId,
      lockToken: String(person.updatedAt.getTime()),
      person: input,
      now: now(),
    });
    expect(updated.ok).toBe(true);
    const refused = await approve();
    expect(refused.ok ? null : refused.error.reason).toBe("blog.review.not_a_reviewer");
  });

  it("موضوع صحي موافق عليه بلا مرجع موثّق: لا نشر؛ بعد التحقق يُنشر ويظهر بمراجعه", async () => {
    await submit();
    expect((await approve()).ok).toBe(true);
    expect(blockersOf(await publish())).toEqual(["no_verified_reference"]);
    await verifyFirstReference();
    const published = await publish();
    expect(published.ok && published.value.firstTime).toBe(true);
    const [shown] = await listPublicArticles(db, clubId, "published");
    expect(shown?.showsPublished).toBe(true);
    expect(shown?.review?.reviewer.id).toBe(reviewer.personId);
    expect((await article()).status).toBe("published");
  });

  it("اختيار الاشتراك لا يلزمه مرجع موثّق", async () => {
    articleId = await createTestArticle(db, clubId, manager.id, { topic: "choosing" });
    await submit();
    await approve();
    expect((await publish()).ok).toBe(true);
  });

  it("تعديل بعد الموافقة يعيده مسودة، والموافقة القديمة لا تنشر النسخة الجديدة", async () => {
    await submit();
    await approve();
    await verifyFirstReference();
    const before = await article();
    const saved = await saveBlogVersion(db, {
      clubId,
      staffId: manager.id,
      articleId,
      lockToken: before.lockToken,
      topic: "training",
      authorId: null,
      content: blogContent("عنوان معدَّل"),
      now: now(),
    });
    expect(saved.ok && saved.value.status).toBe("draft");
    expect(blockersOf(await publish())).toEqual(["not_approved", "review_outdated"]);
    const after = await article();
    expect(after.current.seq).toBe(2);
    // المرجع نفسه بلا تغيير يبقى محققًا في النسخة الجديدة
    expect(after.current.references[0]?.verifiedAt).not.toBeNull();
  });

  it("تعديل المنشور لا يغيّر ما يراه الزائر حتى يُنشر التعديل", async () => {
    await submit();
    await approve();
    await verifyFirstReference();
    await publish();
    const { lockToken } = await article();
    await saveBlogVersion(db, {
      clubId,
      staffId: manager.id,
      articleId,
      lockToken,
      topic: "training",
      authorId: null,
      content: blogContent("نسخة قيد العمل"),
      now: now(),
    });
    const [live] = await listPublicArticles(db, clubId, "published");
    expect(live?.version.seq).toBe(1);
    const [preview] = await listPublicArticles(db, clubId, "visible");
    expect(preview?.version.seq).toBe(2);
    expect(preview?.showsPublished).toBe(false);
  });

  it("المراجعة على نسخة تغيّرت بعد فتحها تُرفض", async () => {
    await submit();
    const stale = await recordReview(db, {
      clubId,
      staffId: reviewer.staff.id,
      articleId,
      versionId: "00000000-0000-4000-8000-000000000000",
      decision: "approved",
      checks: REVIEW_CHECKLIST,
      notes: "",
      now: now(),
    });
    expect(stale.ok ? null : stale.error.reason).toBe("blog.review.version_changed");
  });

  it("طلب التعديل يعيده مسودة بسبب مكتوب، والموافقة بلا كل البنود مرفوضة", async () => {
    await submit();
    const { current } = await article();
    const partial = await recordReview(db, {
      clubId,
      staffId: reviewer.staff.id,
      articleId,
      versionId: current.id,
      decision: "approved",
      checks: ["sources_verified"],
      notes: "",
      now: now(),
    });
    expect(partial.ok ? null : partial.error.reason).toBe("blog.review.checklist_incomplete");
    const changes = await recordReview(db, {
      clubId,
      staffId: reviewer.staff.id,
      articleId,
      versionId: current.id,
      decision: "changes_requested",
      checks: [],
      notes: "المرجع الأول لا يقول هذا.",
      now: now(),
    });
    expect(changes).toEqual({ ok: true, value: "draft" });
  });

  it("الأرشفة تخفي المنشور، والاستعادة تعيده مسودة تمر بالبوابة من جديد", async () => {
    await submit();
    await approve();
    await verifyFirstReference();
    await publish();
    const { archiveBlogArticle, restoreBlogArticle } = await import("./index");
    // الأرشفة ترجع لغات النسخة الظاهرة لإشعار IndexNow بصفحاتها وحدها
    const archived = await archiveBlogArticle(db, {
      clubId,
      staffId: manager.id,
      articleId,
      now: now(),
    });
    expect(archived.ok && archived.value).toMatchObject({ wasLive: true, locales: ["ar"] });
    expect(await listPublicArticles(db, clubId, "published")).toEqual([]);
    expect(await listPublicArticles(db, clubId, "visible")).toEqual([]);
    await restoreBlogArticle(db, { clubId, staffId: manager.id, articleId, now: now() });
    expect(await listPublicArticles(db, clubId, "published")).toEqual([]);
    expect((await article()).publishedVersionId).toBeNull();
  });

  it("كل انتقال سطر تدقيق بلا نصوص", async () => {
    await submit();
    await approve();
    const actions = await db.auditLog.findMany({
      where: { entityType: "blog_article", entityId: articleId },
      orderBy: { createdAt: "asc" },
      select: { action: true, fromState: true, toState: true, data: true },
    });
    expect(actions.map((row) => row.action)).toEqual([
      "blog_article_created",
      "blog_submitted",
      "blog_reviewed",
    ]);
    expect(JSON.stringify(actions)).not.toContain("عنوان");
  });
});
