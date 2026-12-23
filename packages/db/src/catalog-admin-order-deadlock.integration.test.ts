import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  changeProductVersion,
  createDb,
  createOrder,
  createProduct,
  getCatalogProduct,
  staffActor,
  type Db,
} from "./index";
import { productDraft, productTerms } from "./test-support/catalog-admin-fixtures";
import { createPromotion, createTestClub, TEST_NOW } from "./test-support/commerce-fixtures";
import {
  createDbClients,
  disconnectAll,
  orderInput,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "./test-support/commerce-orders";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";

/**
 * تعانق تغيير السعر مع إنشاء الطلب (40P01). الترتيب مفروض بالأقفال لا بالمهل: معاملة ثالثة تمسك صف
 * العرض، فيقف `createOrder` ممسكًا النسخة `FOR SHARE` قبل إدراج سطوره؛ يبدأ تغيير السعر فيقفل المنتج
 * وينتظر النسخة؛ ثم يُطلق العرض فيدرج الطلب سطرًا مفتاحه الأجنبي على المنتج.
 */
const MINUTE_MS = 60_000;
const at = (minutes: number): Date => new Date(TEST_NOW.getTime() + minutes * MINUTE_MS);
const POLL_MS = 20;
const POLL_LIMIT = 200;
/** سعر `PRODUCT_INPUT` الافتراضي (900 ريال)، والخصم `TEST_PERCENT_BPS` = 10%. */
const PRICE_MINOR = 90_000;

let db: Db;
let orders: Db;
let blocker: Db;
let clubId: string;

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  [orders, blocker] = createDbClients(2) as [Db, Db];
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll([db, orders, blocker]);
});

/** ينتظر حتى تقف في القاعدة جملة قفلٍ على الجدول. استطلاع لحالة فعلية، لا افتراض زمني. */
async function waitUntilBlockedOn(table: "promotions" | "product_versions"): Promise<void> {
  const pattern = `%FROM ${table}%FOR %`;
  for (let attempt = 0; attempt < POLL_LIMIT; attempt += 1) {
    const rows = await db.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE ${pattern}`;
    if ((rows[0]?.waiting ?? 0) > 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error(`لم تقف أي معاملة على قفل ${table}`);
}

describe("تغيير السعر أثناء إنشاء طلب للمنتج نفسه", () => {
  it("يعتمدان معًا بلا تعانق: الطلب بسعره المعروض ثم النسخة الجديدة", async () => {
    const actor = staffActor((await createTestStaff(db, clubId, { role: "manager" })).id);
    const productId = randomUUID();
    const draft = productDraft();
    unwrap(await createProduct(db, { productId, clubId, draft, actor, now: TEST_NOW }));
    await db.product.update({ where: { id: productId }, data: { status: "active" } });
    const product = await getCatalogProduct(db, clubId, productId, at(1));
    if (product === undefined) {
      throw new Error("المنتج غير موجود");
    }
    const promotionId = await createPromotion(db, clubId);

    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let locked = (): void => undefined;
    const isLocked = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const holding = blocker.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM promotions WHERE id = ${promotionId}::uuid FOR UPDATE`;
        locked();
        await held;
      },
      { timeout: 10_000 },
    );
    await isLocked;

    const quoted = (PRICE_MINOR * 9) / 10;
    const ordering = createOrder(
      orders,
      orderInput(draft.slug, quoted, { buyer: testBuyer(testPhone(1)), now: at(5) }),
    );
    let changing: ReturnType<typeof changeProductVersion> | undefined;
    try {
      await waitUntilBlockedOn("promotions");
      changing = changeProductVersion(db, {
        productId,
        clubId,
        lockToken: product.lockToken,
        terms: productTerms({ price: "1000" }),
        canChangePublished: true,
        actor,
        now: at(5),
      });
      await waitUntilBlockedOn("product_versions");
    } finally {
      release();
      await holding;
    }

    const [order, change] = await Promise.allSettled([ordering, changing]);
    expect(order).toMatchObject({ status: "fulfilled", value: { ok: true } });
    expect(change).toMatchObject({ status: "fulfilled", value: { ok: true } });
    const item = await db.orderItem.findFirstOrThrow({ where: { productId } });
    expect(item.listPriceMinor).toBe(PRICE_MINOR);
    expect(await db.productVersion.count({ where: { productId } })).toBe(2);
  });
});
