import { REVIEW_CHECKLIST } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  articlesApprovedBy,
  createDb,
  findAdminArticle,
  findPerson,
  listPublicArticles,
  publishBlogArticle,
  recordReview,
  requestRereview,
  saveBlogVersion,
  submitForReview,
  updatePerson,
  verifyReference,
  type Db,
} from "./index";
import {
  blogContent,
  createTestArticle,
  createTestPerson,
  createTestReviewer,
  personInput,
} from "./test-support/blog-fixtures";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/**
 * سلامة المراجعة (القرارات 127–129): الموضوع والمؤلف في النسخة يُراجَعان، ولا يراجع أحد ما كتبه، والنشر
 * يثبّت النسخة المفحوصة، والمنشور الذي فقد مراجعه يعود إلى المراجعة.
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
  articleId = await createTestArticle(db, clubId, manager.id, { topic: "choosing" });
});

async function current() {
  const found = await findAdminArticle(db, clubId, articleId);
  if (found === null) {
    throw new Error("لا مقال");
  }
  return found;
}

async function approveAndPublish() {
  const draft = await current();
  const action = { clubId, articleId, now: now() };
  await submitForReview(db, { ...action, staffId: manager.id, lockToken: draft.lockToken });
  await verifyReference(db, {
    ...action,
    staffId: reviewer.staff.id,
    referenceId: draft.current.references[0]?.id ?? "",
  });
  const reviewed = await recordReview(db, {
    ...action,
    staffId: reviewer.staff.id,
    versionId: draft.current.id,
    decision: "approved",
    checks: REVIEW_CHECKLIST,
    notes: "",
  });
  expect(reviewed.ok).toBe(true);
  const published = await publishBlogArticle(db, {
    ...action,
    staffId: manager.id,
    versionId: draft.current.id,
  });
  expect(published.ok).toBe(true);
}

async function save(change: { topic?: "training"; authorId?: string | null; staffId?: string }) {
  const { lockToken, current: version } = await current();
  return saveBlogVersion(db, {
    clubId,
    staffId: change.staffId ?? manager.id,
    articleId,
    lockToken,
    topic: change.topic ?? version.topic,
    authorId: change.authorId === undefined ? version.authorId : change.authorId,
    content: blogContent(),
    now: now(),
  });
}

describe("الموضوع والمؤلف في النسخة", () => {
  it("تغيير الموضوع وحده نسخة جديدة تُراجَع، والموقع يبقى على موضوع المنشورة", async () => {
    await approveAndPublish();
    const saved = await save({ topic: "training" });
    expect(saved.ok && saved.value.status).toBe("draft");
    expect((await current()).current.seq).toBe(2);
    const [live] = await listPublicArticles(db, clubId, "published");
    expect(live?.topic).toBe("choosing");
  });

  it("تغيير المؤلف وحده لا يظهر في الموقع قبل المراجعة", async () => {
    await approveAndPublish();
    const authorId = await createTestPerson(db, clubId, manager.id, { canAuthor: true });
    expect((await save({ authorId })).ok).toBe(true);
    const [live] = await listPublicArticles(db, clubId, "published");
    expect(live?.author).toBeNull();
    const [preview] = await listPublicArticles(db, clubId, "visible");
    expect(preview?.author?.id).toBe(authorId);
  });
});

describe("فصل المهام", () => {
  async function decide() {
    const draft = await current();
    return recordReview(db, {
      clubId,
      articleId,
      staffId: reviewer.staff.id,
      versionId: draft.current.id,
      decision: "approved",
      checks: REVIEW_CHECKLIST,
      notes: "",
      now: now(),
    });
  }

  it("من أنشأ نسخة العمل لا يوافق عليها", async () => {
    await save({ topic: "training", staffId: reviewer.staff.id });
    const { lockToken } = await current();
    await submitForReview(db, { clubId, articleId, staffId: manager.id, lockToken, now: now() });
    const refused = await decide();
    expect(refused.ok ? null : refused.error.reason).toBe("blog.review.own_version");
  });

  it("المراجع لا يوافق على مقال هو مؤلفه المسمّى", async () => {
    const person = await findPerson(db, clubId, reviewer.personId);
    await updatePerson(db, {
      clubId,
      staffId: manager.id,
      id: reviewer.personId,
      lockToken: person?.lockToken ?? "",
      person: personInput({
        slug: person?.slug ?? "",
        staffUserId: reviewer.staff.id,
        canAuthor: true,
      }),
      now: now(),
    });
    await save({ authorId: reviewer.personId });
    const { lockToken } = await current();
    await submitForReview(db, { clubId, articleId, staffId: manager.id, lockToken, now: now() });
    const refused = await decide();
    expect(refused.ok ? null : refused.error.reason).toBe("blog.review.own_article");
  });
});

describe("تثبيت النسخة وإعادة المراجعة", () => {
  it("النشر بنسخة غير الحالية يُرفض", async () => {
    const refused = await publishBlogArticle(db, {
      clubId,
      staffId: manager.id,
      articleId,
      versionId: "00000000-0000-4000-8000-000000000000",
      now: now(),
    });
    expect(refused.ok ? null : refused.error.reason).toBe("blog.publish.version_changed");
  });

  it("منشور سُحبت موافقة مراجعه: يُعرف بمراجعه، ويعود إلى المراجعة بنسخته نفسها", async () => {
    await approveAndPublish();
    const approved = await articlesApprovedBy(db, clubId, reviewer.personId);
    expect(approved.map((item) => item.locales)).toEqual([["ar"]]);
    const needless = await requestRereview(db, {
      clubId,
      staffId: manager.id,
      articleId,
      now: now(),
    });
    expect(needless.ok ? null : needless.error.reason).toBe("blog.rereview_not_needed");
    const person = await findPerson(db, clubId, reviewer.personId);
    await updatePerson(db, {
      clubId,
      staffId: manager.id,
      id: reviewer.personId,
      lockToken: person?.lockToken ?? "",
      person: personInput({
        slug: person?.slug ?? "",
        staffUserId: reviewer.staff.id,
        consent: false,
      }),
      now: now(),
    });
    const moved = await requestRereview(db, { clubId, staffId: manager.id, articleId, now: now() });
    expect(moved).toEqual({ ok: true, value: "in_review" });
    expect((await current()).current.seq).toBe(1);
  });
});
