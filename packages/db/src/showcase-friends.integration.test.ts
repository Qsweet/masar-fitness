import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, type Db } from "./index";
import { createTestClub } from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/**
 * عرض الأصدقاء من الترحيل (القرار 119): دالة `showcase_seed_friends` تأخذ ظهوره من مفتاحه في آخر إصدار
 * منشور وعنوانه وشارته من تجاوزاته، ولا تكرر عرضًا بمفتاحه الثابت.
 */
let db: Db;
let clubId: string;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

async function publish(seq: number, snapshot: object): Promise<void> {
  const staff = await createTestStaff(db, clubId);
  await db.contentRelease.create({
    data: {
      id: randomUUID(),
      clubId,
      seq,
      snapshot,
      schemaVersion: 1,
      digest: randomBytes(32).toString("hex"),
      source: "publish",
      changedCount: 1,
      publishedBy: staff.id,
      publishedAt: new Date(),
    },
  });
}

function seed() {
  return db.$executeRaw`SELECT "showcase_seed_friends"(${clubId}::uuid)`;
}

function friends() {
  return db.showcaseOffer.findMany({ where: { clubId, seedKey: "friends" } });
}

const override = (value: string) => ({ value, baseHash: "0".repeat(64) });

describe("عرض الأصدقاء من الإصدار المنشور", () => {
  it("بلا إصدار: مخفي بنصوص القسم القديم وزر واتساب وبلا سعر، ولا يتكرر", async () => {
    await seed();
    await seed();
    const rows = await friends();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      visible: false,
      cta: "whatsapp",
      showPrice: false,
      productId: null,
      titleAr: "اشترك مع اثنين من أصدقائك",
      badgeEn: "Friends offer",
    });
  });

  it("المنشور ظاهرًا يبقى ظاهرًا، بعنوانه وشارته من تجاوزات آخر إصدار", async () => {
    await publish(1, { v: 1, texts: {} });
    await publish(2, {
      v: 1,
      texts: {
        "friends.title": { ar: override("تعال مع صديقين"), en: override("Bring two friends") },
        "friends.eyebrow": { ar: override("للأصدقاء") },
      },
      settings: { "home.sections": { friendsOffer: true, items: [] } },
    });
    await seed();
    const [row] = await friends();
    expect(row).toMatchObject({
      visible: true,
      titleAr: "تعال مع صديقين",
      titleEn: "Bring two friends",
      badgeAr: "للأصدقاء",
      badgeEn: "Friends offer",
    });
  });
});
