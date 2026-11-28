import { createHash } from "node:crypto";
import {
  buildSnapshot,
  draftSettings,
  EMPTY_SLIDER,
  ok,
  SETTING_LOCALE,
  settingKey,
  snapshotSettings,
  snapshotShape,
  type SettingId,
  type SettingObject,
} from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ABSENT_LOCK_TOKEN,
  createDb,
  discardDraft,
  DraftConflict,
  findRelease,
  latestRelease,
  listDraftEntries,
  publishContent,
  rollbackContent,
  saveDraftEntries,
  staffActor,
  type Db,
  type DraftRow,
} from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { disconnectAll, testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/**
 * الإعدادات المنظَّمة في المسودة والإصدار (ADMIN_A3_CONTENT §5، القرار 95) على قاعدة حقيقية: صف
 * `setting:<معرّف>` بلغة `*`، وقيود CHECK الموسَّعة، والنشر والاسترجاع والتجاهل تحمل الإعدادات.
 */
const NOW = new Date("2026-11-28T10:00:00Z");
const SOCIAL: SettingObject = {
  instagram: "https://www.instagram.com/club",
  x: "",
  snapchat: "",
  tiktok: "",
};
const OTHER: SettingObject = { ...SOCIAL, x: "https://x.com/club" };
const HASH = "d".repeat(64);
let db: Db;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db]);
});

const snapshotOf = (rows: readonly DraftRow[]) =>
  buildSnapshot(new Map(), EMPTY_SLIDER, draftSettings(rows).settings);
const digestOf = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const shapeOf = (snapshot: unknown) =>
  JSON.stringify(snapshotShape(snapshot) ?? buildSnapshot(new Map()));

async function setup() {
  const clubId = await createTestClub(db);
  const staff = await createTestStaff(db, clubId);
  const who = { clubId, staffId: staff.id, actor: staffActor(staff.id), now: NOW };
  const save = async (id: SettingId, value: SettingObject | null, lockToken?: string) => {
    const row = (await listDraftEntries(db, clubId)).find((item) => item.key === settingKey(id));
    return saveDraftEntries(db, {
      ...who,
      target: id,
      changes: [
        {
          key: settingKey(id),
          locale: SETTING_LOCALE,
          value,
          lockToken: lockToken ?? row?.lockToken ?? ABSENT_LOCK_TOKEN,
        },
      ],
    });
  };
  const publish = async () => {
    const rows = await listDraftEntries(db, clubId);
    const head = await latestRelease(db, clubId);
    const snapshot = snapshotOf(rows);
    return publishContent(db, {
      ...who,
      expectedDigest: digestOf(snapshot),
      expectedLatestId: head?.id ?? null,
      build: (current, previous) => {
        const built = snapshotOf(current);
        return ok({
          snapshot: built,
          digest: digestOf(built),
          changedCount: JSON.stringify(built) === shapeOf(previous) ? 0 : 1,
          slider: EMPTY_SLIDER,
        });
      },
    });
  };
  const settingsOf = async () => draftSettings(await listDraftEntries(db, clubId)).settings;
  return { clubId, who, save, publish, settingsOf };
}

describe("صف الإعداد في المسودة", () => {
  it("يُحفظ كائنًا بلغة * ويُقرأ بقيمته الخام، والقفل المتفائل يرفض الرمز القديم", async () => {
    const { clubId, save, settingsOf } = await setup();
    expect(await save("club.social", SOCIAL)).toEqual({ ok: true, value: 1 });
    const [row] = await listDraftEntries(db, clubId);
    expect(row).toMatchObject({ key: "setting:club.social", locale: "*", value: null });
    expect(row?.raw).toEqual(SOCIAL);
    expect((await settingsOf()).get("club.social")).toEqual(SOCIAL);
    const stale = await save("club.social", OTHER, ABSENT_LOCK_TOKEN);
    expect(stale.ok ? null : stale.error).toBeInstanceOf(DraftConflict);
    expect((await save("club.social", OTHER)).ok).toBe(true);
    expect((await settingsOf()).get("club.social")).toEqual(OTHER);
  });

  it("العودة إلى الافتراضي صف بقيمة NULL لا تجاوز", async () => {
    const { clubId, save, settingsOf } = await setup();
    await save("club.social", SOCIAL);
    expect((await save("club.social", null)).ok).toBe(true);
    expect((await settingsOf()).size).toBe(0);
    expect(await listDraftEntries(db, clubId)).toHaveLength(1);
  });

  it("قيود CHECK: معرّف بشكل خاطئ، ولغة غير *، وقيمة ليست كائنًا، ونص بلغة *", async () => {
    const { clubId, who } = await setup();
    const insert = (key: string, locale: string, value: string) =>
      db.$executeRaw`
        INSERT INTO content_draft_entries (club_id, entry_key, locale, value, updated_by, updated_at)
        VALUES (${clubId}::uuid, ${key}, ${locale}, ${value}::jsonb, ${who.staffId}::uuid, ${NOW})`;
    const text = JSON.stringify({ value: "عنوان", baseHash: HASH });
    await expect(insert("setting:Club Social", "*", "{}")).rejects.toThrow(/key_shape/);
    await expect(insert("other:club.social", "*", "{}")).rejects.toThrow(/key_shape/);
    await expect(insert("setting:club.social", "ar", "{}")).rejects.toThrow(/locale_known/);
    await expect(insert("text:hero.title", "*", text)).rejects.toThrow(/locale_known/);
    await expect(insert("setting:club.social", "*", "[1]")).rejects.toThrow(/value_shape/);
    await expect(insert("text:hero.title", "ar", "{}")).rejects.toThrow(/value_shape/);
    const huge = JSON.stringify({ blob: "x".repeat(300_000) });
    await expect(insert("setting:club.social", "*", huge)).rejects.toThrow(/value_shape/);
    await expect(insert("setting:club.social", "*", JSON.stringify(SOCIAL))).resolves.toBe(1);
    await expect(insert("text:hero.title", "ar", text)).resolves.toBe(1);
  });
});

describe("قيود الترحيل", () => {
  it("القيود الثلاثة أُضيفت NOT VALID ثم تُحقق منها: كلها سارية على الصفوف القائمة", async () => {
    const rows = await db.$queryRaw<{ conname: string; convalidated: boolean }[]>`
      SELECT conname, convalidated FROM pg_constraint
      WHERE conrelid = 'content_draft_entries'::regclass AND contype = 'c' ORDER BY conname`;
    expect(rows).toEqual([
      { conname: "content_draft_entries_key_shape", convalidated: true },
      { conname: "content_draft_entries_locale_known", convalidated: true },
      { conname: "content_draft_entries_value_shape", convalidated: true },
    ]);
  });
});

describe("الإعدادات في الإصدار", () => {
  it("النشر يحمل الإعدادات في اللقطة، والتجاهل يعيد المسودة إليها", async () => {
    const { clubId, who, save, publish, settingsOf } = await setup();
    await save("club.social", SOCIAL);
    const published = await publish();
    expect(published).toMatchObject({ ok: true, value: { seq: 1 } });
    const release = await findRelease(db, clubId, published.ok ? published.value.id : "");
    expect(snapshotSettings(release?.snapshot).settings.get("club.social")).toEqual(SOCIAL);

    await save("club.social", OTHER);
    await save("page.location", {
      parking: { ar: "مواقف أمام النادي.", en: "" },
      arrival: { ar: "", en: "" },
    });
    const rows = await listDraftEntries(db, clubId);
    const discarded = await discardDraft(db, {
      ...who,
      expectedDraftDigest: digestOf(snapshotOf(rows)),
      draftDigest: (current) => digestOf(snapshotOf(current)),
      isDirty: (current, live) => JSON.stringify(snapshotOf(current)) !== shapeOf(live),
    });
    expect(discarded.ok).toBe(true);
    const settings = await settingsOf();
    expect([...settings.keys()]).toEqual(["club.social"]);
    expect(settings.get("club.social")).toEqual(SOCIAL);
  });

  it("الاسترجاع إصدار جديد بإعدادات القديم، والمسودة تعود إليه", async () => {
    const { clubId, who, save, publish, settingsOf } = await setup();
    await save("club.social", SOCIAL);
    const first = await publish();
    await save("club.social", OTHER);
    const second = await publish();
    expect(second).toMatchObject({ ok: true, value: { seq: 2 } });
    const rolled = await rollbackContent(db, {
      ...who,
      releaseId: first.ok ? first.value.id : "",
      expectedLatestId: second.ok ? second.value.id : "",
      isDirty: (rows, live) => JSON.stringify(snapshotOf(rows)) !== shapeOf(live),
      rebuild: (target, previous) => {
        const snapshot = snapshotShape(target) ?? buildSnapshot(new Map());
        return ok({
          snapshot,
          digest: digestOf(snapshot),
          changedCount: JSON.stringify(snapshot) === shapeOf(previous) ? 0 : 1,
          slider: EMPTY_SLIDER,
        });
      },
    });
    expect(rolled).toMatchObject({ ok: true, value: { seq: 3 } });
    const head = await latestRelease(db, clubId);
    const release = await findRelease(db, clubId, head?.id ?? "");
    expect(snapshotSettings(release?.snapshot).settings.get("club.social")).toEqual(SOCIAL);
    expect((await settingsOf()).get("club.social")).toEqual(SOCIAL);
  });
});
