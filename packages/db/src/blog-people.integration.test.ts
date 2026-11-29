import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createPerson,
  findPerson,
  blogImageKind,
  findPublicPerson,
  listPublicPeople,
  updatePerson,
  type Db,
} from "./index";
import {
  blogContent,
  createTestArticle,
  createTestPerson,
  personInput,
} from "./test-support/blog-fixtures";
import { createTestAsset } from "./test-support/media-fixtures";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff, type TestStaff } from "./test-support/staff-fixtures";

/**
 * الأشخاص (القرار 123): الموافقة تُسجَّل بمن ومتى وتُمحى بسحبها، والصفحة العامة للنشط الموافق وحده،
 * والحساب المربوط من النادي نفسه ولشخص واحد، ولا حذف.
 */
let db: Db;
let clubId: string;
let manager: TestStaff;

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
});

async function update(id: string, change: Parameters<typeof personInput>[0]) {
  const person = await findPerson(db, clubId, id);
  return updatePerson(db, {
    clubId,
    staffId: manager.id,
    id,
    lockToken: person?.lockToken ?? "",
    person: personInput({ slug: person?.slug ?? "", ...change }),
    now: new Date(),
  });
}

describe("الأشخاص", () => {
  it("مخفي حتى يكون نشطًا وموافقًا", async () => {
    const id = await createTestPerson(db, clubId, manager.id, { active: false, consent: false });
    const { slug } = (await findPerson(db, clubId, id)) ?? { slug: "" };
    expect(await findPublicPerson(db, clubId, slug)).toBeNull();
    await update(id, { active: true, consent: false });
    expect(await findPublicPerson(db, clubId, slug)).toBeNull();
    await update(id, { active: true, consent: true });
    expect((await findPublicPerson(db, clubId, slug))?.id).toBe(id);
    expect((await listPublicPeople(db, clubId)).map((person) => person.id)).toEqual([id]);
  });

  it("الموافقة بتاريخها ومن سجّلها، وسحبها يمحوهما", async () => {
    const id = await createTestPerson(db, clubId, manager.id, { consent: true });
    const row = await db.person.findUniqueOrThrow({ where: { id } });
    expect(row.consentRecordedBy).toBe(manager.id);
    expect(row.consentRecordedAt).not.toBeNull();
    await update(id, { consent: false });
    const withdrawn = await db.person.findUniqueOrThrow({ where: { id } });
    expect([withdrawn.consentRecordedAt, withdrawn.consentRecordedBy]).toEqual([null, null]);
  });

  it("المعرّف فريد في النادي، والحساب المربوط لشخص واحد ومن النادي نفسه", async () => {
    const first = await createTestPerson(db, clubId, manager.id, { slug: "coach-a" });
    const taken = await createPerson(db, {
      clubId,
      staffId: manager.id,
      person: personInput({ slug: "coach-a" }),
      now: new Date(),
    });
    expect(taken.ok ? null : taken.error.field).toBe("slug");
    const editor = await createTestStaff(db, clubId, { role: "editor" });
    expect((await update(first, { staffUserId: editor.id })).ok).toBe(true);
    const twice = await createPerson(db, {
      clubId,
      staffId: manager.id,
      person: personInput({ staffUserId: editor.id }),
      now: new Date(),
    });
    expect(twice.ok ? null : twice.error.reason).toBe("blog.person.staff_taken");
    const otherClub = await createTestClub(db);
    const stranger = await createTestStaff(db, otherClub);
    const foreign = await createPerson(db, {
      clubId,
      staffId: manager.id,
      person: personInput({ staffUserId: stranger.id }),
      now: new Date(),
    });
    expect(foreign.ok ? null : foreign.error.reason).toBe("blog.person.staff_invalid");
  });

  it("تعديل برمز قفل قديم يُرفض، والحذف ممنوع في القاعدة", async () => {
    const id = await createTestPerson(db, clubId, manager.id);
    const stale = await updatePerson(db, {
      clubId,
      staffId: manager.id,
      id,
      lockToken: "1",
      person: personInput(),
      now: new Date(),
    });
    expect(stale.ok ? null : stale.error.reason).toBe("blog.stale_edit");
    await expect(db.person.delete({ where: { id } })).rejects.toThrow(/person_delete_forbidden/);
  });

  it("لا يربط موظف شخصًا بحسابه هو، ويُدقَّق معرّف الحساب المربوط لا اسمه", async () => {
    const self = await createPerson(db, {
      clubId,
      staffId: manager.id,
      person: personInput({ staffUserId: manager.id }),
      now: new Date(),
    });
    expect(self.ok ? null : self.error.reason).toBe("blog.person.self_link");
    const editor = await createTestStaff(db, clubId, { role: "editor" });
    const id = await createTestPerson(db, clubId, manager.id, { staffUserId: editor.id });
    const row = await db.auditLog.findFirstOrThrow({
      where: { entityId: id, action: "person_created" },
    });
    expect(row.data).toMatchObject({ staffUserId: editor.id });
    expect(JSON.stringify(row.data)).not.toContain("مراجع الاختبار");
  });

  it("حساب شخص وقّع مراجعة لا يُعاد توجيهه، في المجال وفي القاعدة", async () => {
    const editor = await createTestStaff(db, clubId, { role: "editor" });
    const other = await createTestStaff(db, clubId, { role: "editor" });
    const id = await createTestPerson(db, clubId, manager.id, { staffUserId: editor.id });
    const articleId = await createTestArticle(db, clubId, manager.id);
    const version = await db.blogArticleVersion.findFirstOrThrow({ where: { articleId } });
    await db.articleReview.create({
      data: {
        clubId,
        articleId,
        versionId: version.id,
        reviewerId: id,
        staffUserId: editor.id,
        decision: "changes_requested",
        notes: "صحح المرجع.",
        createdAt: new Date(),
      },
    });
    const moved = await update(id, { staffUserId: other.id });
    expect(moved.ok ? null : moved.error.reason).toBe("blog.person.staff_locked");
    await expect(
      db.person.update({ where: { id }, data: { staffUserId: other.id } }),
    ).rejects.toThrow(/person_staff_link_locked/);
  });

  it("صورة الشخص تُخدَّم ظاهرًا وحده، ونوعها «شخص»؛ وصورة المسودة على المعاينة وحدها", async () => {
    const photo = await createTestAsset(db, clubId, manager.id);
    const id = await createTestPerson(db, clubId, manager.id, {
      photoAssetId: photo.id,
      active: false,
    });
    expect(await blogImageKind(db, clubId, photo.hash, "published")).toBeNull();
    await update(id, { photoAssetId: photo.id, active: true, consent: true });
    expect(await blogImageKind(db, clubId, photo.hash, "published")).toBe("person");
    const cover = await createTestAsset(db, clubId, manager.id);
    await createTestArticle(db, clubId, manager.id, {
      content: blogContent("بغلاف", { coverAssetId: cover.id, mediaIds: [cover.id] }),
    });
    expect(await blogImageKind(db, clubId, cover.hash, "published")).toBeNull();
    expect(await blogImageKind(db, clubId, cover.hash, "visible")).toBe("article");
  });
});
