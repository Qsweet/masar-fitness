/**
 * عالم اختبار أداة تنظيف البيانات التجريبية (deploy/demo-purge.mjs): بيانات بالعلامات التي يكتبها الكود
 * الحقيقي (معاينة يلا ستارت، العضو التجريبي، مزوّد في بيئة الاختبار)، ومعها ما يجب أن يبقى.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseBuyerName, type SignedContract } from "@masar/domain";
import type { Db } from "../client";
import { createOrder, markOrderPaid } from "../commerce";
import { TEST_NOW } from "./commerce-constants";
import {
  createAssessedService,
  createPlan,
  createTestClub,
  type TestProduct,
} from "./commerce-fixtures";
import { orderInput, testBuyer, testDatabaseUrl, testPhone, unwrap } from "./commerce-orders";
import { createApprovedDigitalProgram, type ApprovedDigitalProgram } from "./digital-fixtures";
import {
  applyTestSnapshot,
  openTestAttempt,
  paymentSnapshot,
  sessionSnapshot,
} from "./payments-fixtures";
import { ensureCustomer } from "./raw-order";
import { resetCommerceTables } from "./reset-database";
import { createTestStaff } from "./staff-fixtures";

const SCRIPT = fileURLToPath(new URL("../../../../deploy/demo-purge.mjs", import.meta.url));
export const PLAN_PRICE = 149_900;
export const PROGRAM_PRICE = 49_900;
const ADDON_PRICE = 5_000;
const HOUR_MS = 3_600_000;
const DIGEST_BYTES = 32;
/** جوال العضو التجريبي الثابت (packages/db/prisma/seed-guard.ts). */
const DEMO_MOBILE = "0550123456";
const DEMO_ADDON_SLUG = "demo-addon";
export const OLD_PROGRAM_NAME = "عَزْم";
export const BUYER_NAME = "مشترك تجريبي";

export interface DemoWorld {
  readonly clubId: string;
  readonly staffId: string;
  readonly plan: TestProduct;
  readonly digital: ApprovedDigitalProgram;
  /** هل كانت الإضافة التجريبية في القاعدة قبل الاختبار (قاعدة بُذرت)؟ تُعاد حالتها بعده. */
  readonly addonPreexisted: boolean;
}

let phoneIndex = 0;
function nextPhone(): string {
  phoneIndex += 1;
  return testPhone(phoneIndex);
}

export function runTool(args: readonly string[], env: Record<string, string> = {}) {
  const run = spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH ?? "", DATABASE_URL: testDatabaseUrl(), ...env },
    encoding: "utf8",
  });
  return { code: run.status, output: run.stdout + run.stderr };
}

/** الإقراران اللذان يكتبهما المشغّل بيده: نسخة احتياطية حديثة، وقبول تعليق محفّزات منع الحذف. */
export const ACKNOWLEDGEMENTS = ["--backup-verified", "--suspend-delete-guards"];

/** وسائط التنظيف كما يطبعها الجرد: الأعداد والحدّ الزمني. */
export function purgeArguments(): string[] {
  const line = /^purge arguments: (.+)$/m.exec(runTool(["inventory"]).output)?.[1];
  if (line === undefined) throw new Error("الجرد لم يطبع وسائط التنظيف");
  return ["purge", ...line.split(" "), ...ACKNOWLEDGEMENTS];
}

async function ensureDemoCatalog(db: Db, clubId: string, planId: string): Promise<boolean> {
  const existing = await db.product.findUnique({ where: { slug: DEMO_ADDON_SLUG } });
  if (existing === null) {
    await db.product.create({
      data: {
        clubId,
        kind: "addon",
        slug: DEMO_ADDON_SLUG,
        status: "active",
        nameAr: "إضافة تجريبية",
        nameEn: "Demo add-on",
        summaryAr: "للتجربة فقط.",
        summaryEn: "For testing only.",
        versions: { create: { priceMinor: ADDON_PRICE, validFrom: TEST_NOW } },
        offeredWith: { create: { membershipProductId: planId } },
      },
    });
  } else {
    await db.product.update({ where: { id: existing.id }, data: { status: "active" } });
  }
  const coupons = [
    { code: "DEMO10", nameAr: "كوبون تجريبي", nameEn: "Demo coupon" },
    { code: "DEMOONCE", nameAr: "كوبون تجريبي لمرة", nameEn: "Demo single-use" },
    // كوبون حقيقي نشط: يبقى كما هو
    { code: "REAL10", nameAr: "خصم الافتتاح", nameEn: "Opening offer" },
  ];
  for (const coupon of coupons) {
    await db.promotion.create({
      data: {
        clubId,
        ...coupon,
        status: "active",
        discountKind: "percentage",
        percentBps: 1000,
        audience: "anyone",
        scope: "all_products",
        startsAt: TEST_NOW,
      },
    });
  }
  return existing !== null;
}

/** يفرّغ ويبني الثابت: نادٍ بإعداداته، موظف مالك، باقة، برنامج رقمي باسمه القديم، وكتالوج البذرة. */
export async function buildDemoWorld(db: Db): Promise<DemoWorld> {
  await db.customerOtpChallenge.deleteMany();
  await resetCommerceTables(db);
  const clubId = await createTestClub(db);
  const staff = await createTestStaff(db, clubId, { role: "owner" });
  const plan = await createPlan(db, clubId, { priceMinor: PLAN_PRICE, durationMonths: 12 });
  const digital = await createApprovedDigitalProgram(db, clubId, PROGRAM_PRICE);
  await db.product.update({
    where: { id: digital.program.productId },
    data: { nameAr: OLD_PROGRAM_NAME, nameEn: "AZM" },
  });
  const addonPreexisted = await ensureDemoCatalog(db, clubId, plan.productId);
  return { clubId, staffId: staff.id, plan, digital, addonPreexisted };
}

export async function cleanDemoWorld(db: Db, world: DemoWorld | undefined): Promise<void> {
  await db.customerOtpChallenge.deleteMany();
  await resetCommerceTables(db);
  if (world?.addonPreexisted === true) {
    await db.product.update({ where: { slug: DEMO_ADDON_SLUG }, data: { status: "active" } });
  }
}

const E164_PREFIX_LENGTH = 4;

/** `phoneE164`: طلب لعميل قائم (جواله الدولي كما في صفّه)، وإلا عميل جديد. */
export async function newPlanOrder(
  db: Db,
  world: DemoWorld,
  now = TEST_NOW,
  phoneE164?: string,
): Promise<string> {
  const mobile = phoneE164 === undefined ? nextPhone() : `0${phoneE164.slice(E164_PREFIX_LENGTH)}`;
  const input = orderInput(world.plan.slug, PLAN_PRICE, { buyer: testBuyer(mobile), now });
  return unwrap(await createOrder(db, input)).orderId;
}

function pay(db: Db, orderId: string, provider: string, paymentId: string, amountMinor: number) {
  return markOrderPaid(db, {
    orderId,
    payment: { provider, providerPaymentId: paymentId, amountMinor, currency: "SAR" },
    actor: "provider",
    now: TEST_NOW,
    withoutReceipt: true,
  }).then(unwrap);
}

/** طلب معاينة يلا ستارت كما يكتبه `settlePreview`: بريد `@preview.invalid` ومعرّف الدفعة معرّف الطلب. */
export async function addPreviewOrder(db: Db, world: DemoWorld, phone = nextPhone()) {
  const input = orderInput(world.digital.program.slug, PROGRAM_PRICE, {
    buyer: testBuyer(phone, BUYER_NAME),
    digital: { ...world.digital.checkout, email: `${randomUUID()}@preview.invalid` },
  });
  const { orderId } = unwrap(await createOrder(db, input));
  await pay(db, orderId, "preview", orderId, PROGRAM_PRICE);
  return orderId;
}

function demoContract(): SignedContract {
  const content = '["2027-01-01",["",""],[]]';
  const version = createHash("sha256").update(content, "utf8").digest("hex");
  return { brand: "club", content, version, signerName: unwrap(parseBuyerName("عضو تجريبي")) };
}

/** طلب العضو التجريبي كما تكتبه seed-demo-member.ts. */
export async function addSeedMemberOrder(db: Db, world: DemoWorld): Promise<string> {
  const input = orderInput(world.plan.slug, PLAN_PRICE, { buyer: testBuyer(DEMO_MOBILE) });
  // موقّع كطلب أُنشئ والعقد منشور (القرار 183): دليله محمي من الحذف، والأداة وحدها ترفع حمايته
  const { orderId } = unwrap(await createOrder(db, { ...input, contract: demoContract() }));
  await pay(db, orderId, "demo_seed", "DEMO-SEED-PAY-001", PLAN_PRICE);
  return orderId;
}

/** طلب دفعته محاولة في بيئة اختبار المزوّد عبر طبقة الدفع الحقيقية. */
export async function addTestModeOrder(db: Db, world: DemoWorld): Promise<string> {
  const orderId = await newPlanOrder(db, world);
  await settleInTestMode(db, orderId);
  return orderId;
}

export async function settleInTestMode(db: Db, orderId: string): Promise<void> {
  const attempt = await openTestAttempt(db, orderId);
  const paid = sessionSnapshot(attempt, [paymentSnapshot(attempt, "paid")]);
  await applyTestSnapshot(db, attempt, paid, TEST_NOW);
}

/** طلب «يبدو حقيقيًا»: مدفوع عند مزوّد بلا أي محاولة في بيئة الاختبار تثبت أنه تجريبي. */
export async function addUnprovenPaidOrder(db: Db, world: DemoWorld): Promise<string> {
  const orderId = await newPlanOrder(db, world);
  await pay(db, orderId, "moyasar", randomUUID(), PLAN_PRICE);
  return orderId;
}

const digest = () => randomBytes(DIGEST_BYTES).toString("hex");

/** بيانات تتبع الالتحاق والطلب: كل جدول فرعي يُحذف منه يأخذ صفًا. */
export async function addOrderChildren(db: Db, world: DemoWorld, orderId: string): Promise<void> {
  const later = new Date(TEST_NOW.getTime() + HOUR_MS);
  const base = { clubId: world.clubId, orderId, createdAt: TEST_NOW };
  await db.digitalActivity.create({ data: { orderId, activityKey: "day-1" } });
  await db.digitalHydration.create({ data: { orderId, recordedOn: "2026-06-15", waterCups: 3 } });
  await db.digitalMeasure.create({
    data: { orderId, recordedOn: "2026-06-15", sealedValue: digest() },
  });
  await db.digitalReadiness.create({
    data: { orderId, recordedOn: "2026-06-15", sealedPayload: digest() },
  });
  await db.digitalSupportCase.create({ data: { orderId, question: "سؤال تجريبي" } });
  await db.digitalEnrollmentFreeze.create({
    data: { orderId, requestedDays: 7, startedAt: later },
  });
  await db.orderTracking.create({ data: { ...base, consentAnalytics: true, consentAds: false } });
  await db.trackingBrowserPurchase.create({ data: { orderId, createdAt: TEST_NOW } });
  await db.trackingOutbox.create({
    data: {
      ...base,
      provider: "ga4",
      eventName: "purchase",
      eventId: orderId,
      nextAttemptAt: later,
      eventTime: TEST_NOW,
      updatedAt: TEST_NOW,
    },
  });
  await db.orderReceipt.create({ data: { ...base, nextAttemptAt: later, updatedAt: TEST_NOW } });
}

/** جلسة ورمز دخول لعميل بلا طلب، ثم صاحب محفظة فارغة (يبقى صفّه) وصاحب طلب تقييم (يُحذف). */
export async function addVisitorRows(db: Db, world: DemoWorld) {
  const { clubId } = world;
  const later = new Date(TEST_NOW.getTime() + HOUR_MS);
  const visitor = await ensureCustomer(db, clubId, nextPhone());
  await db.customerSession.create({
    data: { clubId, customerId: visitor, tokenDigest: digest(), expiresAt: later },
  });
  await db.customerOtpChallenge.create({
    data: { clubId, phoneE164: nextPhone(), codeDigest: digest(), expiresAt: later },
  });
  const walletPhone = nextPhone();
  const walletOwner = await ensureCustomer(db, clubId, walletPhone);
  await db.walletAccount.create({ data: { clubId, customerId: walletOwner } });
  // جلسة دخول لمن يبقى صفّه: تُحذف هي أيضًا
  await db.customerSession.create({
    data: { clubId, customerId: walletOwner, tokenDigest: digest(), expiresAt: later },
  });
  const service = await createAssessedService(db, clubId, { priceMinor: PLAN_PRICE });
  const leadPhone = nextPhone();
  const lead = await ensureCustomer(db, clubId, leadPhone);
  await db.assessmentRequest.create({
    data: {
      clubId,
      customerId: lead,
      productId: service.productId,
      customerName: "عميل تقييم",
      customerPhoneE164: leadPhone,
      locale: "ar",
      idempotencyKey: randomUUID(),
      requestFingerprint: digest(),
      createdAt: TEST_NOW,
    },
  });
  return { visitor, walletOwner, walletPhone, lead };
}

interface DigestRow {
  readonly tablename: string;
}

/** بصمة كل صفوف القاعدة وتسلسل أرقام الطلبات وحالة كل المحفّزات: أي كتابة تغيّرها. */
export async function databaseDigest(db: Db): Promise<string> {
  const tables = await db.$queryRaw<DigestRow[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename`;
  const parts: string[] = [];
  for (const { tablename } of tables) {
    const rows = await db.$queryRawUnsafe<{ d: string }[]>(
      `SELECT count(*)::text || ':' || coalesce(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS d
       FROM "${tablename}" t`,
    );
    parts.push(`${tablename}=${rows[0]?.d ?? ""}`);
  }
  const state = await db.$queryRaw<{ d: string }[]>`
    SELECT (SELECT last_value::text || is_called::text FROM order_reference_seq) || ';' ||
      (SELECT string_agg(tgrelid::regclass::text || tgname || tgenabled::text, ',' ORDER BY 1)
         FROM pg_trigger WHERE NOT tgisinternal) AS d`;
  return [...parts, state[0]?.d ?? ""].join("\n");
}
