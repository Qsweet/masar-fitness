import { randomUUID } from "node:crypto";
import { createDb, type Db } from "@masar/db";
import {
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
} from "@masar/db/test-support";
import { hasPermission, type Permission, type StaffRole } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** ENG-050: محتوى يلا ستارت يُنشر فورًا، فيلزمه إذن النشر وسطر تدقيق. قاعدة حقيقية. */
class Denied extends Error {}
class Redirected extends Error {}

let db: Db;
let clubId = "";
let staff = { id: "", clubId: "", role: "owner" as StaffRole };

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Redirected(path);
  },
}));
vi.mock("@/server/admin/guard", () => ({
  requireStaff: (permission: Permission) =>
    hasPermission(staff.role, permission)
      ? Promise.resolve({ staff })
      : Promise.reject(new Denied(permission)),
}));

const { resetYallaCmsAction, saveYallaCmsAction } = await import("./online-cms");
const { readYallaCms } = await import("@/server/online/cms");

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

beforeEach(async () => {
  await db.contentDraftEntry.deleteMany({ where: { clubId } });
});

async function actAs(role: StaffRole): Promise<void> {
  const { id } = await createTestStaff(db, clubId, { role });
  staff = { id, clubId, role };
}

function heroForm(title: string): FormData {
  const form = new FormData();
  form.set("hero_title", title);
  return form;
}

function auditRows() {
  return db.auditLog.findMany({
    where: { actor: `staff:${staff.id}` },
    orderBy: { createdAt: "asc" },
    select: { clubId: true, entityType: true, entityId: true, action: true, data: true },
  });
}

describe("محرر محتوى يلا ستارت", () => {
  it("المحرر لا يغيّر الصفحة المنشورة ولا يعيدها", async () => {
    await actAs("editor");
    const title = `عنوان ${randomUUID()}`;
    await expect(saveYallaCmsAction(heroForm(title))).rejects.toBeInstanceOf(Denied);
    await expect(resetYallaCmsAction()).rejects.toBeInstanceOf(Denied);
    expect((await readYallaCms()).hero.title).not.toBe(title);
  });

  it("المدير يحفظ ثم يستعيد، ولكل منهما سطر تدقيق باسمه وأسماء الأقسام المتغيرة بلا محتواها", async () => {
    await actAs("manager");
    const title = `عنوان ${randomUUID()}`;
    await expect(saveYallaCmsAction(heroForm(title))).rejects.toBeInstanceOf(Redirected);
    expect((await readYallaCms()).hero.title).toBe(title);
    await expect(resetYallaCmsAction()).rejects.toBeInstanceOf(Redirected);
    expect((await readYallaCms()).hero.title).not.toBe(title);
    const entry = { clubId, entityType: "content_draft", entityId: clubId };
    expect(await auditRows()).toEqual([
      { ...entry, action: "online_content_saved", data: { sections: "hero" } },
      { ...entry, action: "online_content_reset", data: { sections: "hero" } },
    ]);
  });
});
