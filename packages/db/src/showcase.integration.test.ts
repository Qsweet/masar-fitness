import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assetUsage,
  createDb,
  findShowcaseOffer,
  isShowcaseImage,
  isUnused,
  listLiveShowcaseOffers,
  priceShowcaseOffer,
  quoteCart,
  staffActor,
  updateShowcaseOffer,
  type Db,
} from "./index";
import {
  createPlan,
  createPromotion,
  createTestClub,
  type TestProduct,
} from "./test-support/commerce-fixtures";
import { testDatabaseUrl } from "./test-support/commerce-orders";
import { createTestAsset } from "./test-support/media-fixtures";
import { resetCommerceTables } from "./test-support/reset-database";
import { createTestStaff } from "./test-support/staff-fixtures";
import {
  createTestShowcaseOffer,
  linkedShowcaseContent,
  showcaseOfferContent,
} from "./test-support/showcase-fixtures";

const PRICE = 100_000;
const DISCOUNTED = 90_000;
const STARTS = new Date("2026-12-01T00:00:00Z");
const ENDS = new Date("2026-12-05T21:00:00Z");
const JUST_BEFORE = new Date(ENDS.getTime() - 1);
const ACTOR = staffActor("00000000-0000-4000-8000-000000000002");

let db: Db;
let clubId: string;
let plan: TestProduct;

async function automaticPromotion(change: Record<string, unknown> = {}) {
  return createPromotion(db, clubId, {
    scope: "listed_products",
    products: { create: [{ productId: plan.productId }] },
    startsAt: STARTS,
    endsAt: ENDS,
    ...change,
  });
}

function quoteAt(now: Date) {
  return quoteCart(db, { planSlug: plan.slug, addonSlugs: [], couponCode: null }, now);
}

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 12 });
});

describe("عرض الواجهة المربوط بعرض تسعير: النهاية الحقيقية واحدة", () => {
  it("قبل النهاية بمللي ثانية: ظاهر بسعره المخصوم والسلة تخصمه؛ عندها: يختفي والسلة بلا خصم", async () => {
    const promotionId = await automaticPromotion();
    const id = await createTestShowcaseOffer(
      db,
      clubId,
      linkedShowcaseContent(plan.productId, promotionId),
    );
    const before = await listLiveShowcaseOffers(db, clubId, JUST_BEFORE);
    expect(before.map((entry) => entry.record.id)).toEqual([id]);
    expect(before[0]?.quote?.total.amountMinor).toBe(DISCOUNTED);
    expect(before[0]?.record.window?.endsAt).toEqual(ENDS);
    const cartBefore = await quoteAt(JUST_BEFORE);
    expect(cartBefore.ok && cartBefore.value.total.amountMinor).toBe(DISCOUNTED);

    expect(await listLiveShowcaseOffers(db, clubId, ENDS)).toEqual([]);
    const cartAt = await quoteAt(ENDS);
    expect(cartAt.ok && cartAt.value.total.amountMinor).toBe(PRICE);
  });

  it("خصم متوقف أو مستنفد في النافذة: العرض لا يُرسم (لا سعر معروض لا يُدفع)", async () => {
    const promotionId = await automaticPromotion({ status: "paused" });
    await createTestShowcaseOffer(db, clubId, linkedShowcaseContent(plan.productId, promotionId));
    expect(await listLiveShowcaseOffers(db, clubId, JUST_BEFORE)).toEqual([]);
    const exhausted = await automaticPromotion({ maxRedemptionsPerCustomer: 1 });
    const record = await findShowcaseOffer(
      db,
      clubId,
      await createTestShowcaseOffer(db, clubId, linkedShowcaseContent(plan.productId, exhausted)),
    );
    // حد للعميل لا يُطبَّق قبل معرفة الجوال: خصمه ليس في عرض السعر العام
    expect(record === null ? null : await priceShowcaseOffer(db, record, JUST_BEFORE)).toEqual({
      applies: false,
      quote: null,
    });
  });

  it("الباقة المؤرشفة: العرض لا يُرسم", async () => {
    const promotionId = await automaticPromotion();
    await createTestShowcaseOffer(db, clubId, linkedShowcaseContent(plan.productId, promotionId));
    await db.product.update({ where: { id: plan.productId }, data: { status: "archived" } });
    expect(await listLiveShowcaseOffers(db, clubId, JUST_BEFORE)).toEqual([]);
  });
});

describe("عرض الواجهة بنافذته", () => {
  it("واتساب بلا سعر: ظاهر حتى نهايته، وعندها يختفي؛ والمخفي لا يُرسم", async () => {
    const id = await createTestShowcaseOffer(
      db,
      clubId,
      showcaseOfferContent({ startsAt: STARTS, endsAt: ENDS }),
    );
    await createTestShowcaseOffer(db, clubId, showcaseOfferContent({ visible: false }));
    const live = await listLiveShowcaseOffers(db, clubId, JUST_BEFORE);
    expect(live.map((entry) => [entry.record.id, entry.quote])).toEqual([[id, null]]);
    expect(await listLiveShowcaseOffers(db, clubId, ENDS)).toEqual([]);
    expect(await listLiveShowcaseOffers(db, clubId, new Date(STARTS.getTime() - 1))).toEqual([]);
  });

  it("بالترتيب ثم الأقدم، وعرض نادٍ آخر لا يظهر", async () => {
    const second = await createTestShowcaseOffer(
      db,
      clubId,
      showcaseOfferContent({ sortOrder: 2 }),
    );
    const first = await createTestShowcaseOffer(db, clubId, showcaseOfferContent({ sortOrder: 1 }));
    await createTestShowcaseOffer(db, await createTestClub(db), showcaseOfferContent());
    const live = await listLiveShowcaseOffers(db, clubId, JUST_BEFORE);
    expect(live.map((entry) => entry.record.id)).toEqual([first, second]);
  });
});

describe("كتابة عرض الواجهة", () => {
  it("القفل المتفائل، والحفظ بلا تغيير مرفوض، وسطر تدقيق لكل كتابة", async () => {
    const id = await createTestShowcaseOffer(db, clubId, showcaseOfferContent());
    const record = await findShowcaseOffer(db, clubId, id);
    const input = { clubId, id, actor: ACTOR, now: new Date(), lockToken: record?.lockToken ?? "" };
    const same = await updateShowcaseOffer(db, { ...input, content: showcaseOfferContent() });
    expect(!same.ok && same.error.reason).toBe("showcase.no_changes");
    const hidden = showcaseOfferContent({ visible: false });
    expect((await updateShowcaseOffer(db, { ...input, content: hidden })).ok).toBe(true);
    const stale = await updateShowcaseOffer(db, { ...input, content: showcaseOfferContent() });
    expect(!stale.ok && stale.error.reason).toBe("showcase.stale_edit");
    const audit = await db.auditLog.findMany({
      where: { entityType: "showcase_offer", entityId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((row) => [row.action, row.toState])).toEqual([
      ["showcase_offer_created", "visible"],
      ["showcase_offer_updated", "hidden"],
    ]);
  });

  it("قيود القاعدة: الشراء لباقة، والمربوط بلا نافذة خاصة، ولا حذف", async () => {
    const id = await createTestShowcaseOffer(db, clubId, showcaseOfferContent());
    await expect(
      db.$executeRaw`UPDATE showcase_offers SET cta = 'buy', whatsapp_message_ar = '',
        whatsapp_message_en = '' WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/showcase_offers_cta_shape/);
    const promotionId = await automaticPromotion();
    await expect(
      db.$executeRaw`UPDATE showcase_offers SET promotion_id = ${promotionId}::uuid,
        product_id = ${plan.productId}::uuid WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/showcase_offers_window_shape/);
    await expect(
      db.$executeRaw`UPDATE showcase_offers SET show_price = true WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/showcase_offers_price_shape/);
    await expect(
      db.$executeRaw`DELETE FROM showcase_offers WHERE id = ${id}::uuid`,
    ).rejects.toThrow(/showcase_offer_delete_forbidden/);
    await expect(db.$executeRaw`TRUNCATE showcase_offers CASCADE`).rejects.toThrow(
      /showcase_offer_delete_forbidden/,
    );
    const columns = await db.$queryRaw<{ name: string }[]>`
      SELECT column_name AS name FROM information_schema.columns
      WHERE table_name = 'showcase_offers' AND column_name = 'group_size'`;
    expect(columns).toEqual([]);
  });
});

describe("صورة عرض الواجهة", () => {
  it("صورة يستعملها عرض (ولو مخفيًا) مستعملة فلا تُحذف", async () => {
    const staff = await createTestStaff(db, clubId);
    const asset = await createTestAsset(db, clubId, staff.id);
    await createTestShowcaseOffer(
      db,
      clubId,
      showcaseOfferContent({ imageId: asset.id, visible: false }),
    );
    const usage = await assetUsage(db, asset.id);
    expect(usage.showcaseOffers).toBe(1);
    expect(isUnused(usage)).toBe(false);
  });

  it("خدمة الصورة للعامة: لعرض ظاهر في نافذته وحده، باستعلام صغير على البصمة", async () => {
    const staff = await createTestStaff(db, clubId);
    const shown = await createTestAsset(db, clubId, staff.id);
    const hidden = await createTestAsset(db, clubId, staff.id);
    await createTestShowcaseOffer(
      db,
      clubId,
      showcaseOfferContent({ imageId: shown.id, startsAt: STARTS, endsAt: ENDS }),
    );
    await createTestShowcaseOffer(
      db,
      clubId,
      showcaseOfferContent({ imageId: hidden.id, visible: false }),
    );
    expect(await isShowcaseImage(db, clubId, shown.hash, JUST_BEFORE)).toBe(true);
    expect(await isShowcaseImage(db, clubId, shown.hash, ENDS)).toBe(false);
    expect(await isShowcaseImage(db, clubId, hidden.hash, JUST_BEFORE)).toBe(false);
    expect(await isShowcaseImage(db, await createTestClub(db), shown.hash, JUST_BEFORE)).toBe(
      false,
    );
  });
});
