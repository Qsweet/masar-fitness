import { randomUUID } from "node:crypto";
import {
  createDb,
  createPaymentAttempt,
  listDraftEntries,
  markOrderPaid,
  type Db,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
  type TestProduct,
} from "@masar/db/test-support";
import { draftSettings, EMPTY_SLIDER, money, type LegalSetting } from "@masar/domain";
import { vi } from "vitest";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import { draftLegalPages, publishLegalPages } from "./legal-publisher";

export { legalPage, sha256Hex } from "./legal-publisher";

/**
 * شراء النادي بقاعدة حقيقية ومحتوى منشور حقيقي لاختبارات موافقة الشراء (القرار 161): إجراء الشراء نفسه
 * يقرأ الإصدار المنشور ويكتب الطلب. المحاكى حدود Next وحدها (التحويل والكوكي والحد) وحدّ المعاينة.
 * استدعِ `mockCheckoutRuntime` قبل الاستيراد الديناميكي لأي كود خادم.
 */
export const PRICE = 100_000;
export const REDIRECT = "NEXT_REDIRECT";
const FIRST_PHONE = 700;
const MOBILE_SUFFIX_DIGITS = 8;

/** حدّ المعاينة (كوكي مختوم وجلسة موظف): حين يُفعَّل يرى الطلب مسودة النادي الحقيقية. */
export const preview = { on: false };
let db: Db | undefined;
let clubId = "";
let staffId = "";
let plan: TestProduct | undefined;
let phone = FIRST_PHONE;

export function testDb(): Db {
  if (!db) throw new Error("openCheckout first");
  return db;
}

export function mockCheckoutRuntime(): void {
  vi.doMock("@/server/db", () => ({ getDb: testDb }));
  vi.doMock("@/server/env", () => ({
    getEnv: () => ({
      SITE_URL: "http://127.0.0.1:3100",
      CHECKOUT_ENABLED: true,
      CHECKOUT_PREVIEW: false,
    }),
  }));
  vi.doMock("next/cache", () => ({ refresh: vi.fn() }));
  vi.doMock("next/navigation", () => ({
    notFound: () => {
      throw new Error("NEXT_NOT_FOUND");
    },
    redirect: (path: string) => {
      throw new Error(`${REDIRECT} ${path}`);
    },
  }));
  vi.doMock("next/headers", () => ({
    headers: () => Promise.resolve(new Headers({ host: "127.0.0.1:3100" })),
    cookies: () =>
      Promise.resolve({ get: () => undefined, set: () => undefined, delete: () => undefined }),
  }));
  vi.doMock("@/server/content/preview", () => ({
    previewTexts: async () =>
      preview.on
        ? {
            target: { kind: "draft" },
            releaseId: null,
            overrides: new Map(),
            slider: EMPTY_SLIDER,
            settings: draftSettings(await listDraftEntries(testDb(), clubId)).settings,
          }
        : null,
  }));
  vi.doMock("@/server/checkout/throttle", () => ({
    allowSubmitForMobile: () => true,
    allowSubmitFromIp: () => true,
    requestIp: () => Promise.resolve("203.0.113.1"),
  }));
}

export async function openCheckout(): Promise<void> {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  // الموقع يقرأ محتوى أقدم نادٍ، وقاعدة الاختبار المشتركة قد تحمل ناديًا تجريبيًا أقدم
  await db.club.update({ where: { id: clubId }, data: { createdAt: new Date(0) } });
  staffId = (await createTestStaff(db, clubId)).id;
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
}

export async function closeCheckout(): Promise<void> {
  await resetCommerceTables(testDb());
  await testDb().$disconnect();
}

const author = () => ({ db: testDb(), clubId, staffId });

/** يحفظ الصفحتين في المسودة كما تفعل اللوحة، بلا نشر. */
export function draftLegal(terms: LegalSetting, returns: LegalSetting): Promise<void> {
  return draftLegalPages(author(), { "legal.terms": terms, "legal.returns": returns });
}

/** يحفظ الصفحتين وينشرهما إصدارًا. */
export function publishLegal(terms: LegalSetting, returns: LegalSetting): Promise<void> {
  return publishLegalPages(author(), { "legal.terms": terms, "legal.returns": returns });
}

/** ينشر عقد النادي (القرار 183)، أو يخفيه بنسخة غير منشورة. */
export function publishContract(contract: LegalSetting): Promise<void> {
  return publishLegalPages(author(), { "legal.contract": contract });
}

/** محاولة دفع حيّة للطلب، كما يبدؤها زر «ادفع». */
export async function startAttempt(orderId: string): Promise<void> {
  const started = await createPaymentAttempt(testDb(), {
    orderId,
    provider: "test",
    providerMode: "test",
    minPaymentMinutes: 1,
    now: new Date(),
  });
  if (!started.ok) throw started.error;
}

export async function payOrder(orderId: string): Promise<void> {
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: PRICE,
    currency: "SAR",
  };
  const paid = await markOrderPaid(testDb(), {
    orderId,
    payment,
    now: new Date(),
    actor: "provider",
  });
  if (!paid.ok) throw paid.error;
}

/** نموذج شراء بمفتاح وجوال جديدين؛ الحالة الأولى تأتي من المستدعي بعد استيراد كود الخادم. */
export function checkoutForm(
  initial: (total: ReturnType<typeof money>, locale: "ar", agreement: null) => CheckoutFormState,
  overrides: Record<string, string> = {},
): { state: CheckoutFormState; data: FormData } {
  if (!plan) throw new Error("openCheckout first");
  const idempotencyKey = randomUUID();
  phone += 1;
  const data = new FormData();
  const fields = {
    name: "عميل اختبار",
    mobile: `05${String(phone).padStart(MOBILE_SUFFIX_DIGITS, "0")}`,
    email: "buyer@example.com",
    coupon: "",
    idempotencyKey,
    quotedTotalMinor: String(PRICE),
    locale: "ar",
    slug: plan.slug,
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) {
    data.append(key, value);
  }
  return { state: { ...initial(money(PRICE), "ar", null), idempotencyKey }, data };
}
