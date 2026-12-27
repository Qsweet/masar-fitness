import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createDb,
  createOrder,
  listMembershipPasses,
  listMembershipPlans,
  markOrderPaid,
  PROMOTIONS_NOT_ACKNOWLEDGED,
  runPlansLaunch,
  type Db,
  type PlansLaunchRun,
} from "./index";
import {
  createDbClients,
  createPromotion,
  createTestClub,
  createTestStaff,
  digitalPurchases,
  disconnectAll,
  orderInput,
  resetCommerceTables,
  seedPlansLaunchWorld,
  TEST_NOW,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
  type PlansLaunchWorld,
} from "./test-support";

/**
 * إطلاق باقات 2027 (القرار 186): خطة بلا كتابة، ثم تنفيذ واحد في معاملة واحدة لا يكتب فوق ما غيّره المالك، وكل
 * خطوة مرة واحدة. ومن اشترى البرنامج المخفي يبقى على حقه.
 */
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);
const PRICE = 49_900;
const DRAFTS = 7;

let db: Db;
let world: PlansLaunchWorld;

beforeAll(() => {
  db = createDb(testDatabaseUrl());
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await seedPlansLaunchWorld(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

const run = (overrides: Partial<PlansLaunchRun> = {}, client: Db = db) =>
  runPlansLaunch(client, {
    apply: true,
    clubSlug: world.clubSlug,
    staffEmail: world.staffEmail,
    data: world.data,
    clock: () => later(10),
    ...overrides,
  });

const bySlug = (slug: string) =>
  db.product.findUniqueOrThrow({
    where: { slug },
    include: { versions: { include: { benefits: { orderBy: { sortOrder: "asc" } } } } },
  });
const setProduct = (slug: string, data: Parameters<Db["product"]["update"]>[0]["data"]) =>
  db.product.update({ where: { slug }, data });

/** كل ما قد يُكتب في الكتالوج والتدقيق. */
async function snapshot() {
  return {
    products: await db.product.findMany({ orderBy: { id: "asc" } }),
    versions: await db.productVersion.findMany({ orderBy: { id: "asc" } }),
    benefits: await db.productBenefit.findMany({ orderBy: { id: "asc" } }),
    audits: await db.auditLog.count(),
  };
}

const labels = async (slug: string) =>
  (await bySlug(slug)).versions[0]?.benefits.map((benefit) => benefit.labelAr);

describe("الخطة والرفض", () => {
  it("بلا apply: كل نص وخطوة في الخطة ولا كتابة", async () => {
    const before = await snapshot();
    const report = unwrap(await run({ apply: false }));
    expect(report.plan.refusals).toEqual([]);
    expect(report.plan.steps.filter((step) => step.action === "publish")).toHaveLength(DRAFTS);
    const text = report.text.join("\n");
    expect(text).toContain("نشر pi-day-pass «يوم واحد» بسعر 115.00");
    expect(text).toContain(
      "الملخص (ar): دخول ليوم واحد يشمل صالة الحديد والمسبح والجاكوزي والساونا والبخار.",
    );
    expect(text).toContain(`إخفاء ${world.hidden.program.slug}`);
    expect(text).toContain("«الباقة الأساسية — يلا ستارت» ← «شهر واحد»");
    expect(text).toContain("«12 شهرا» ← «12 شهرًا»");
    expect(await snapshot()).toEqual(before);
  });

  it("سعر غير سعر القائمة: رفض الكل بسطر عربي يقول أي باقة وأي سعر", async () => {
    const { id } = await bySlug("pi-week-pass");
    await db.$transaction([
      db.$executeRaw`SET LOCAL session_replication_role = replica`,
      db.$executeRaw`UPDATE product_versions SET price_minor = 20000 WHERE product_id = ${id}::uuid`,
    ]);
    const before = await snapshot();
    expect(await run()).toMatchObject({ ok: false, error: { reason: "plans_launch.refused" } });
    expect(await snapshot()).toEqual(before);
    const { plan, text } = unwrap(await run({ apply: false }));
    expect(plan.refusals).toHaveLength(1);
    expect(text.at(-1)).toContain("pi-week-pass: السعر الحالي 200.00 وسعر قائمة 2027 هو 227.00");
  });

  it("منتج ناقص أو محتوى مختلف أو نادٍ وموظف ملتبسان: رفض بلا كتابة", async () => {
    await createTestClub(db);
    expect(await run({ clubSlug: undefined })).toMatchObject({ ok: false });
    expect(await run({ staffEmail: undefined })).toMatchObject({ ok: false });
    const manager = await createTestStaff(db, world.clubId, { role: "manager" });
    expect(await run({ staffEmail: manager.email })).toMatchObject({
      ok: false,
      error: { reason: "price_import.staff_ambiguous" },
    });
    const [first, ...rest] = world.data.products;
    const missing = {
      ...world.data,
      products: first ? [{ ...first, slug: "pi-none" }, ...rest] : [],
    };
    const absent = unwrap(await run({ apply: false, data: missing }));
    expect(absent.plan.refusals[0]).toContain("شغّل prices:import");
    await db.$transaction([
      db.$executeRaw`SET LOCAL session_replication_role = replica`,
      db.$executeRaw`UPDATE digital_offers SET content = '{"sessions":[1]}' WHERE access_days = 90`,
    ]);
    const before = await snapshot();
    expect(await run()).toMatchObject({ ok: false, error: { reason: "plans_launch.refused" } });
    expect(await snapshot()).toEqual(before);
  });

  it("عرض أو كوبون يغطي ما يُنشر: يُذكر بسعره المحصَّل، ولا تنفيذ بلا إقرار", async () => {
    await createPromotion(db, world.clubId, {
      code: "SAVE100",
      discountKind: "fixed_amount",
      amountMinor: 10_000,
      percentBps: null,
      currency: "SAR",
    });
    const { text } = unwrap(await run({ apply: false }));
    expect(text.join("\n")).toContain("كوبون SAVE100، على كل المنتجات، ساري: يُحصَّل 15.00");
    const before = await snapshot();
    expect(await run()).toMatchObject({
      ok: false,
      error: { reason: PROMOTIONS_NOT_ACKNOWLEDGED },
    });
    expect(await snapshot()).toEqual(before);
    expect(unwrap(await run({ acknowledgePromotions: true })).applied).toBe(true);
  });
});

describe("التنفيذ", () => {
  it("السبع منشورة بنصوصها، والترتيب من الأقصر، وبرنامج 42 يومًا مخفي، والاسمان موحَّدان", async () => {
    const prices = await db.productVersion.findMany({ select: { id: true, priceMinor: true } });
    unwrap(await run());

    const plans = (await listMembershipPlans(db, later(11))).filter(
      (plan) =>
        [world.quarter, world.half, world.year].some((known) => known.slug === plan.slug) ||
        plan.slug.startsWith("pi-"),
    );
    expect(plans.map((plan) => plan.paidMonths)).toEqual([1, 3, 6, 12]);
    expect(plans.at(-1)?.name.ar).toBe("12 شهرًا");
    const passes = await listMembershipPasses(db, later(11));
    expect(passes.map((pass) => pass.slug)).toEqual(["pi-day-pass", "pi-week-pass"]);

    const pass = ["صالة الحديد", "المسبح", "الجاكوزي", "الساونا", "البخار"];
    expect(await labels("pi-day-pass")).toEqual(pass);
    expect(await labels("pi-week-pass")).toEqual(pass);
    // الأشهر: ما يصح لكل مدة، بلا «شهر مجانًا»
    expect(await labels("pi-one-month")).toEqual([
      "صالة الحديد",
      "التمارين الوظيفية",
      "الحصص الجماعية",
      "المسبح",
      "الجاكوزي",
      "الساونا",
      "البخار",
    ]);
    expect(await bySlug("pi-yalla-start-3-months")).toMatchObject({
      status: "active",
      summaryAr: "برنامج يلا ستارت كاملًا لمدة 90 يومًا، بالمحتوى نفسه في كل المدد.",
    });
    const { slug } = world.program.program;
    expect(await bySlug(slug)).toMatchObject({ nameAr: "شهر واحد", status: "active", slug });
    expect((await bySlug(world.hidden.program.slug)).status).toBe("draft");
    expect(await db.product.count({ where: { status: "archived" } })).toBe(0);
    // لا سعر تغيّر ولا نسخة أُضيفت
    expect(await db.productVersion.findMany({ select: { id: true, priceMinor: true } })).toEqual(
      prices,
    );
    expect(await db.auditLog.count({ where: { action: "product_published" } })).toBe(DRAFTS);
  });

  it("الإعادة بلا أثر، وما أخفاه المالك أو أظهره بعد الإطلاق يبقى", async () => {
    unwrap(await run());
    const after = await snapshot();
    const again = unwrap(await run({ clock: () => later(12) }));
    expect(new Set(again.plan.steps.map((step) => step.action))).toEqual(new Set(["done"]));
    expect(await snapshot()).toEqual(after);

    await setProduct("pi-day-pass", { status: "draft" });
    await setProduct(world.hidden.program.slug, { status: "active" });
    unwrap(await run({ clock: () => later(13) }));
    expect((await bySlug("pi-day-pass")).status).toBe("draft");
    expect((await bySlug(world.hidden.program.slug)).status).toBe("active");
  });

  it("ما كتبه المالك يبقى: الملخص والمزايا والترتيب والاسم، والفارغ وحده يُملأ", async () => {
    await setProduct("pi-day-pass", { summaryAr: "نص المالك", sortOrder: 50 });
    await setProduct(world.program.program.slug, { nameAr: "اسم المالك" });
    const [version] = (await bySlug("pi-one-month")).versions;
    await db.productBenefit.create({
      data: {
        versionId: version?.id ?? "",
        labelAr: "ميزة المالك",
        labelEn: "Owner",
        sortOrder: 0,
      },
    });
    await setProduct("pi-week-pass", { status: "archived" });
    unwrap(await run());
    expect(await bySlug("pi-day-pass")).toMatchObject({
      summaryAr: "نص المالك",
      summaryEn: "One day of access to the strength floor, pool, jacuzzi, sauna and steam room.",
      sortOrder: 50,
      status: "active",
    });
    expect((await bySlug(world.quarter.slug)).sortOrder).toBe(0);
    expect(await labels("pi-one-month")).toEqual(["ميزة المالك"]);
    expect((await bySlug(world.program.program.slug)).nameAr).toBe("اسم المالك");
    expect((await bySlug("pi-week-pass")).status).toBe("archived");
  });

  it("تشغيلان متزامنان: كل خطوة مرة واحدة", async () => {
    const clients = createDbClients(2);
    try {
      const results = await Promise.all(clients.map((client) => run({}, client)));
      expect(results.map((result) => result.ok)).toEqual([true, true]);
    } finally {
      await disconnectAll(clients);
    }
    expect(await db.auditLog.count({ where: { action: "product_published" } })).toBe(DRAFTS);
    expect(await db.auditLog.count({ where: { action: "product_unpublished" } })).toBe(1);
  });
});

it("إخفاء 42 يومًا: المشترك كما هو، والمعلّق يُدفع ويُفعَّل، ولا طلب جديد، والتجديد بمدة أخرى يضيف أيامه", async () => {
  const purchases = digitalPurchases(() => db);
  const email = "live@example.test";
  const account = await purchases.buy({ offer: world.hidden, email, paidDay: 0 });
  const pending = await purchases.order({
    offer: world.hidden,
    email: "p@example.test",
    paidDay: 0,
  });
  const read = () => db.digitalEnrollment.findUniqueOrThrow({ where: { orderId: account } });
  const before = await read();
  unwrap(await run({ clock: () => later(5) }));
  expect(await read()).toEqual(before);

  const paid = {
    provider: "test",
    providerPaymentId: pending,
    amountMinor: PRICE,
    currency: "SAR",
  };
  const settled = { orderId: pending, payment: paid, now: later(6), actor: "provider" } as const;
  unwrap(await markOrderPaid(db, settled));
  expect(
    (await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId: pending } })).grantedAt,
  ).toEqual(later(6));

  const refused = await createOrder(
    db,
    orderInput(world.hidden.program.slug, PRICE, {
      buyer: testBuyer(testPhone(7)),
      digital: { ...world.hidden.checkout, email: "new@example.test" },
      now: later(7),
    }),
  );
  expect(refused).toMatchObject({ ok: false, error: { reason: "cart.product_unavailable" } });

  await purchases.buy({ offer: world.program, email, paidDay: 1, accountOrderId: account });
  const days = ((await read()).expiresAt?.getTime() ?? 0) - (before.expiresAt?.getTime() ?? 0);
  expect(days / 86_400_000).toBe(30);
});
