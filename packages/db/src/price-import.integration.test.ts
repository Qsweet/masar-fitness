import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  getCatalogProduct,
  changeProductVersion,
  markOrderPaid,
  runPriceImport,
  staffActor,
  type Db,
  type PriceImportData,
  type PriceImportRun,
} from "./index";
import {
  createDbClients,
  createPlan,
  createTestClub,
  disconnectAll,
  orderInput,
  IMPORT_FREE_TEXT,
  resetCommerceTables,
  seedPriceImportWorld,
  TEST_PRICES,
  setOfferDays,
  TEST_NOW,
  testDatabaseUrl,
  unwrap,
  type ApprovedDigitalProgram,
  type TestProduct,
} from "./test-support";

/**
 * استيراد أسعار 2027 (القرار 174): خطة بلا كتابة، ثم تطبيق في معاملة واحدة بدوال الكتالوج، مرة لكل سطر.
 * لا يؤرشف ولا يمس طلبًا سابقًا ولا يستبدل سعرًا غيّره المالك بعد أول تشغيل.
 */
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);
const FREE_BENEFIT = { ar: IMPORT_FREE_TEXT, en: IMPORT_FREE_TEXT };

let db: Db;
let clubId: string;
let clubSlug: string;
let staffId: string;
let staffEmail: string;
let quarter: TestProduct;
let half: TestProduct;
let year: TestProduct;
let program: ApprovedDigitalProgram;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  ({ clubId, clubSlug, staffId, staffEmail, quarter, half, year, program } =
    await seedPriceImportWorld(db));
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

function run(overrides: Partial<PriceImportRun> = {}, client: Db = db) {
  return runPriceImport(client, {
    apply: true,
    clubSlug,
    staffEmail,
    data: TEST_PRICES,
    now: later(10),
    ...overrides,
  });
}

const actions = (report: { plan: { lines: readonly { id: string; action: string }[] } }) =>
  Object.fromEntries(report.plan.lines.map((line) => [line.id, line.action]));

async function snapshot() {
  const [products, versions, audits] = await Promise.all([
    db.product.count({ where: { clubId } }),
    db.productVersion.count({ where: { product: { clubId } } }),
    db.auditLog.count({ where: { clubId } }),
  ]);
  return { products, versions, audits };
}

async function current(productId: string, now = later(20)) {
  const product = await getCatalogProduct(db, clubId, productId, now);
  if (product === undefined) {
    throw new Error("product not found");
  }
  const version = product.currentVersion;
  return {
    status: product.status,
    slug: product.slug,
    priceMinor: version?.price.amountMinor,
    bonusMonths: version?.bonusMonths,
    benefits: version?.benefits,
    versions: product.versions.length,
  };
}

const EXPECTED = {
  "club:days:1": "create_plan",
  "club:days:7": "create_plan",
  "club:months:1": "create_plan",
  "club:months:3": "reprice_plan",
  "club:months:6": "keep_plan",
  "club:months:12": "reprice_plan",
  "digital:days:7": "create_tier",
  "digital:days:30": "keep_tier",
  "digital:days:90": "create_tier",
  "digital:days:180": "create_tier",
  "digital:days:365": "create_tier",
};

describe("الخطة", () => {
  it("بلا apply: الخطة كاملة ولا كتابة، ونص الأشهر المجانية يُذكر ولا يُغيَّر", async () => {
    const before = await snapshot();
    const report = unwrap(await run({ apply: false }));
    expect(report.applied).toBe(false);
    expect(actions(report)).toEqual(EXPECTED);
    expect(await snapshot()).toEqual(before);
    const text = report.text.join("\n");
    expect(text).toContain(`${year.slug} (active): السعر 4249.00 ← 3999.00`);
    expect(text).toContain("الأشهر المجانية 2 ← 0");
    expect(text).toContain("«شهران مجانًا»");
    expect(text).toContain("«يوم واحد» (pi-day-pass) بسعر 115.00");
  });

  it("النادي الملتبس والموظف الملتبس: رفض بلا كتابة", async () => {
    await createTestClub(db);
    expect(await run({ clubSlug: undefined })).toMatchObject({
      ok: false,
      error: { reason: "price_import.club_ambiguous" },
    });
    expect(await run({ clubSlug: "no-such-club" })).toMatchObject({ ok: false });
    // مالكان نشطان (المعتمِد والمشغّل) بلا تسمية: لا يُخمَّن من تُنسب إليه الكتابة
    const before = await snapshot();
    expect(await run({ staffEmail: undefined })).toMatchObject({
      ok: false,
      error: { reason: "price_import.staff_ambiguous" },
    });
    expect(await run({ staffEmail: "nobody@example.test" })).toMatchObject({ ok: false });
    expect(await snapshot()).toEqual(before);
    expect((await run()).ok).toBe(true);
  });
});

describe("التطبيق", () => {
  it("القائم يُسعَّر بنسخة جديدة ويبقى معرّفه ومزاياه وحالته، والجديد مسودة، وكل سطر مختوم", async () => {
    const report = unwrap(await run());
    expect(report.applied).toBe(true);
    expect(actions(report)).toEqual(EXPECTED);

    expect(await current(quarter.productId)).toMatchObject({
      status: "active",
      slug: quarter.slug,
      priceMinor: 64_900,
      versions: 2,
    });
    expect(await current(year.productId)).toMatchObject({
      status: "active",
      priceMinor: 399_900,
      bonusMonths: 0,
      benefits: [FREE_BENEFIT],
      versions: 2,
    });
    expect(await current(half.productId)).toMatchObject({ priceMinor: 224_900, versions: 1 });
    // النسخة السابقة أُغلقت ولم تُحذف
    const old = await db.productVersion.findUniqueOrThrow({ where: { id: year.versionId } });
    expect(old).toMatchObject({ priceMinor: 424_900, bonusMonths: 2, validUntil: later(10) });

    const created = await db.product.findMany({
      where: {
        slug: { in: ["pi-day-pass", "pi-week-pass", "pi-one-month", "pi-yalla-start-week"] },
      },
      include: { versions: { include: { digitalOffer: true } } },
      orderBy: { slug: "asc" },
    });
    expect(created.map((product) => [product.slug, product.status, product.kind])).toEqual([
      ["pi-day-pass", "draft", "membership"],
      ["pi-one-month", "draft", "membership"],
      ["pi-week-pass", "draft", "membership"],
      ["pi-yalla-start-week", "draft", "digital_program"],
    ]);
    const [day, month, week, tier] = created.map((product) => product.versions[0]);
    expect(day).toMatchObject({ priceMinor: 11_500, durationDays: 1, durationMonths: null });
    expect(week).toMatchObject({ priceMinor: 22_700, durationDays: 7 });
    expect(month).toMatchObject({ priceMinor: 43_000, durationMonths: 1, bonusMonths: 0 });
    expect(tier).toMatchObject({
      priceMinor: 19_900,
      digitalOffer: { accessDays: 7, content: { sessions: [] }, approvedById: staffId },
    });
    expect(await db.product.count({ where: { status: "archived" } })).toBe(0);

    const marks = await db.auditLog.findMany({ where: { action: "product_price_imported" } });
    expect(marks).toHaveLength(Object.keys(EXPECTED).length);
    expect(marks.every((mark) => mark.actor === staffActor(staffId))).toBe(true);
  });

  it("الإعادة بلا أثر، وسعر غيّره المالك بعد أول تشغيل لا يُستبدل", async () => {
    unwrap(await run());
    const after = await snapshot();
    const again = unwrap(await run({ now: later(11) }));
    expect(new Set(Object.values(actions(again)))).toEqual(new Set(["done"]));
    expect(await snapshot()).toEqual(after);

    const product = await getCatalogProduct(db, clubId, quarter.productId, later(12));
    unwrap(
      await changeProductVersion(db, {
        productId: quarter.productId,
        clubId,
        lockToken: product?.lockToken ?? "",
        terms: {
          priceMinor: 59_900,
          durationMonths: 3,
          durationDays: null,
          bonusMonths: 0,
          benefits: [],
        },
        canChangePublished: true,
        actor: staffActor(staffId),
        now: later(12),
      }),
    );
    unwrap(await run({ now: later(13) }));
    expect((await current(quarter.productId)).priceMinor).toBe(59_900);
  });

  it("طلب مدفوع قبل الاستيراد يبقى بسعره ومدته واشتراكه", async () => {
    const { orderId } = unwrap(
      await createOrder(db, orderInput(year.slug, 424_900, { now: later(1) })),
    );
    const payment = {
      provider: "test",
      providerPaymentId: orderId,
      amountMinor: 424_900,
      currency: "SAR",
    };
    unwrap(await markOrderPaid(db, { orderId, now: later(2), actor: "provider", payment }));
    const read = async () => ({
      order: await db.order.findUniqueOrThrow({ where: { id: orderId } }),
      items: await db.orderItem.findMany({ where: { orderId } }),
      memberships: await db.membership.findMany({ where: { orderId } }),
    });
    const before = await read();
    unwrap(await run());
    expect(await read()).toEqual(before);
    expect(before.items[0]).toMatchObject({ listPriceMinor: 424_900, bonusMonths: 2 });
  });

  it("مدتان متطابقتان أو معرّف مأخوذ: السطر موقوف وحده والباقي يُطبَّق", async () => {
    const twin = await createPlan(db, clubId, { priceMinor: 500_000, durationMonths: 12 });
    await db.product.update({ where: { id: half.productId }, data: { status: "archived" } });
    await db.product.create({
      data: {
        clubId,
        kind: "addon",
        slug: "pi-day-pass",
        nameAr: "آخر",
        nameEn: "Other",
        summaryAr: "",
        summaryEn: "",
      },
    });
    const report = unwrap(await run());
    expect(actions(report)).toMatchObject({
      "club:months:12": "blocked",
      "club:days:1": "blocked",
      // المؤرشف لا يُطابَق ولا يُعاد نشره: مسودة جديدة
      "club:months:6": "create_plan",
      "club:months:3": "reprice_plan",
    });
    expect((await current(year.productId)).priceMinor).toBe(424_900);
    expect((await current(twin.productId)).priceMinor).toBe(500_000);
    expect(await db.product.findUnique({ where: { id: half.productId } })).toMatchObject({
      status: "archived",
    });
    // بعد حلّ الالتباس يُستورد الموقوف وحده
    await db.product.update({ where: { id: twin.productId }, data: { status: "archived" } });
    const second = actions(unwrap(await run({ now: later(11) })));
    expect(second).toMatchObject({ "club:months:12": "reprice_plan", "club:months:3": "done" });
  });

  it("برنامج قائم بمدة خارج القائمة: يُذكر ولا يُمس، والمدد الخمس تنسخ محتواه", async () => {
    await setOfferDays(db, 42);
    const report = unwrap(await run());
    expect(report.plan.notes).toHaveLength(1);
    expect(report.plan.notes[0]).toContain(program.program.slug);
    expect(actions(report)).toMatchObject({ "digital:days:30": "create_tier" });
    const offer = await db.digitalOffer.findUniqueOrThrow({
      where: { versionId: program.program.versionId },
      include: { version: true },
    });
    expect(offer).toMatchObject({
      accessDays: 42,
      version: { priceMinor: 49_900, validUntil: null },
    });
  });

  it("سطر فاسد في الدفعة: تتراجع المعاملة كلها", async () => {
    const digital = TEST_PRICES.digital.map((line, index) =>
      index === TEST_PRICES.digital.length - 1 ? { ...line, priceMinor: 0 } : line,
    );
    const broken: PriceImportData = { ...TEST_PRICES, digital };
    const before = await snapshot();
    expect(await run({ data: broken })).toMatchObject({
      ok: false,
      error: { reason: "catalog.price_import_invalid_line" },
    });
    expect(await snapshot()).toEqual(before);
  });

  it("تشغيلان متزامنان: يتسلسلان، وكل سطر يُكتب مرة واحدة", async () => {
    const clients = createDbClients(2);
    try {
      const results = await Promise.all(clients.map((client) => run({}, client)));
      expect(results.map((result) => result.ok)).toEqual([true, true]);
    } finally {
      await disconnectAll(clients);
    }
    expect(await db.auditLog.count({ where: { action: "product_price_imported" } })).toBe(
      Object.keys(EXPECTED).length,
    );
    expect((await current(quarter.productId)).versions).toBe(2);
    expect(await db.product.count({ where: { slug: "pi-day-pass" } })).toBe(1);
  });
});
