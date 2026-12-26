import { randomUUID } from "node:crypto";
import { validateDigitalTier } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createDigitalTier,
  createOrder,
  markOrderPaid,
  staffActor,
  type Db,
} from "./index";
import type { ChangeDigitalOfferInput } from "./index";
import {
  buyDigital,
  changeTierOffer,
  createTestClub,
  createTier,
  createTierWorld,
  currentTierVersion,
  orderInput,
  publishTier,
  resetCommerceTables,
  TEST_DIGITAL_ACCESS_DAYS,
  TEST_DIGITAL_TERMS,
  TEST_NOW,
  testDatabaseUrl,
  TIER_BASE_PRICE as PRICE,
  TIER_CONTENT as CONTENT,
  tierDraft as draft,
  tierLater as later,
  unwrap,
  type ApprovedDigitalProgram,
  type TierWorld,
} from "./test-support";

/**
 * مدد يلا ستارت من اللوحة (القرار 174): إنشاء مدة بنسخ المحتوى، وتغيير السعر والأيام بنسخة جديدة.
 */
const WEEK_PRICE = 19_900;
const MS_PER_DAY = 86_400_000;

let db: Db;
let world: TierWorld;
let clubId: string;
let staffId: string;
let base: ApprovedDigitalProgram;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await createTierWorld(db);
  ({ clubId, staffId, base } = world);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const create = (slug: string, accessDays = 7, productId: string = randomUUID()) =>
  createTier(world, slug, accessDays, productId);
const currentVersionId = (productId: string, now: Date) =>
  currentTierVersion(world, productId, now);
const publish = (productId: string, now: Date) => publishTier(world, productId, now);
const change = (versionId: string, overrides: Partial<ChangeDigitalOfferInput> = {}, client = db) =>
  changeTierOffer(world, versionId, overrides, client);
const buy = (slug: string, versionId: string, priceMinor: number, now: Date) =>
  buyDigital(world, { slug, versionId, priceMinor }, now);
describe("إنشاء مدة", () => {
  it("منتج مسودة بعرضه: المحتوى والشروط من المصدر، والمصدر لا يُمس", async () => {
    const productId = randomUUID();
    expect(unwrap(await create("yalla-week", 7, productId))).toEqual({
      productId,
      replayed: false,
    });
    const product = await db.product.findUniqueOrThrow({
      where: { id: productId },
      include: { versions: { include: { digitalOffer: true } } },
    });
    expect(product).toMatchObject({ kind: "digital_program", status: "draft", slug: "yalla-week" });
    expect(product.versions).toHaveLength(1);
    expect(product.versions[0]).toMatchObject({
      priceMinor: WEEK_PRICE,
      durationMonths: null,
      durationDays: null,
      validUntil: null,
      digitalOffer: {
        accessDays: 7,
        termsVersion: TEST_DIGITAL_TERMS,
        content: CONTENT,
        approvedById: staffId,
      },
    });
    const source = await db.digitalOffer.findUniqueOrThrow({
      where: { versionId: base.program.versionId },
    });
    expect(source).toMatchObject({ accessDays: TEST_DIGITAL_ACCESS_DAYS, content: CONTENT });
    const audit = await db.auditLog.findFirstOrThrow({ where: { action: "product_created" } });
    expect(audit.data).toMatchObject({
      kind: "digital_program",
      accessDays: 7,
      priceMinor: WEEK_PRICE,
      contentFromVersionId: base.program.versionId,
    });
  });

  it("الإرسال الثاني إعادة، والمعرّف النصي المأخوذ مرفوض، والمصدر من نادٍ آخر غير موجود", async () => {
    const productId = randomUUID();
    unwrap(await create("yalla-week", 7, productId));
    expect(unwrap(await create("yalla-week", 7, productId)).replayed).toBe(true);
    expect(await create("yalla-week")).toMatchObject({
      ok: false,
      error: { reason: "catalog.slug_taken" },
    });
    const otherClub = await createTestClub(db);
    const foreign = await createDigitalTier(db, {
      productId: randomUUID(),
      clubId: otherClub,
      sourceVersionId: base.program.versionId,
      tier: draft("foreign", 7),
      staffId,
      actor: staffActor(staffId),
      now: later(1),
    });
    expect(foreign).toMatchObject({ ok: false, error: { reason: "catalog.product_not_found" } });
    expect(await db.product.count({ where: { kind: "digital_program" } })).toBe(2);
  });

  it("الأيام من القائمة وحدها، والسعر موجب", () => {
    const bad = (accessDays: string, price = "199") =>
      validateDigitalTier({
        slug: "x",
        nameAr: "مدة",
        nameEn: "Tier",
        summaryAr: "",
        summaryEn: "",
        sortOrder: "0",
        price,
        accessDays,
      });
    expect(bad("14")).toMatchObject({ ok: false, error: [{ field: "accessDays" }] });
    expect(bad("")).toMatchObject({ ok: false });
    expect(bad("30", "0")).toMatchObject({ ok: false, error: [{ field: "price" }] });
    expect([7, 30, 90, 180, 365].every((days) => bad(String(days)).ok)).toBe(true);
  });

  it("تُنشر من شاشة المنتج وتُشترى بأيامها؛ وبرنامج بلا عرض لا يُنشر", async () => {
    const { productId } = unwrap(await create("yalla-week"));
    expect(unwrap(await publish(productId, later(2))).status).toBe("active");
    const versionId = await currentVersionId(productId, later(3));
    const enrollment = await buy("yalla-week", versionId, WEEK_PRICE, later(3));
    const days =
      ((enrollment.expiresAt?.getTime() ?? 0) - (enrollment.grantedAt?.getTime() ?? 0)) /
      MS_PER_DAY;
    expect(days).toBe(7);

    const bare = await db.product.create({
      data: {
        clubId,
        kind: "digital_program",
        slug: "bare",
        nameAr: "برنامج",
        nameEn: "Program",
        summaryAr: "وصف",
        summaryEn: "Summary",
        versions: { create: { priceMinor: 100, currency: "SAR", validFrom: TEST_NOW } },
      },
    });
    expect(await publish(bare.id, later(2))).toMatchObject({
      ok: false,
      error: { reason: "catalog.publish_blocked.no_current_version" },
    });
  });
});

describe("تغيير السعر والأيام", () => {
  it("السعر ⇒ نسخة جديدة بعرضها، والطلب المعلّق يُدفع بسعره ومدته", async () => {
    const pending = unwrap(
      await createOrder(
        db,
        orderInput(base.program.slug, PRICE, { now: later(2), digital: base.checkout }),
      ),
    ).orderId;
    const changed = unwrap(await change(base.program.versionId, { priceMinor: 129_900 }));
    expect(changed).toMatchObject({ written: "version", sharedWith: 0 });
    const next = await db.digitalOffer.findUniqueOrThrow({
      where: { versionId: changed.versionId },
      include: { version: true },
    });
    expect(next).toMatchObject({
      accessDays: TEST_DIGITAL_ACCESS_DAYS,
      content: CONTENT,
      termsVersion: TEST_DIGITAL_TERMS,
      version: { priceMinor: 129_900, validFrom: later(5), validUntil: null },
    });
    const old = await db.productVersion.findUniqueOrThrow({
      where: { id: base.program.versionId },
    });
    expect(old).toMatchObject({ priceMinor: PRICE, validUntil: later(5) });
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "product_version_created" },
    });
    expect(audit.data).toMatchObject({
      changed: "price",
      priceMinor: 129_900,
      previousPriceMinor: PRICE,
    });

    const payment = {
      provider: "test",
      providerPaymentId: pending,
      amountMinor: PRICE,
      currency: "SAR",
    };
    unwrap(
      await markOrderPaid(db, { orderId: pending, now: later(6), actor: "provider", payment }),
    );
    // السعر القديم لا يُشترى به من جديد
    const stale = orderInput(base.program.slug, PRICE, { now: later(7), digital: base.checkout });
    expect((await createOrder(db, stale)).ok).toBe(false);
    const fresh = await buy(base.program.slug, changed.versionId, 129_900, later(7));
    expect(fresh.versionId).toBe(changed.versionId);
  });

  it("السعر والأيام معًا نسخة واحدة؛ والسعر نفسه لا نسخة", async () => {
    const both = unwrap(
      await change(base.program.versionId, { priceMinor: 1_000, accessDays: 90 }),
    );
    expect(both.written).toBe("version");
    expect(await db.productVersion.count({ where: { product: { clubId } } })).toBe(2);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { action: "product_version_created" },
    });
    expect(audit.data).toMatchObject({ changed: "price,access_days" });
    const same = unwrap(
      await change(both.versionId, { priceMinor: 1_000, accessDays: 90, now: later(6) }),
    );
    expect(same.written).toBe("content");
    expect(await db.productVersion.count({ where: { product: { clubId } } })).toBe(2);
  });

  it("نسخة لم تعد السارية، أو منشور بلا صلاحية النشر: يُرفض ولا يُكتب شيء", async () => {
    const first = unwrap(await change(base.program.versionId, { priceMinor: 1_000 }));
    expect(
      await change(base.program.versionId, { priceMinor: 2_000, now: later(6) }),
    ).toMatchObject({ ok: false, error: { reason: "catalog.stale_edit" } });
    expect(
      await change(first.versionId, {
        priceMinor: 2_000,
        canChangePublished: false,
        now: later(6),
      }),
    ).toMatchObject({ ok: false, error: { reason: "catalog.publish_required" } });
    expect(await db.productVersion.count({ where: { product: { clubId } } })).toBe(2);
  });
});
