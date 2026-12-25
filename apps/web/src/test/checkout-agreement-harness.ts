import { createHash, randomUUID } from "node:crypto";
import {
  ABSENT_LOCK_TOKEN,
  createDb,
  latestRelease,
  listDraftEntries,
  publishContent,
  saveDraftEntries,
  staffActor,
  type Db,
  type DraftRow,
} from "@masar/db";
import {
  createPlan,
  createTestClub,
  createTestStaff,
  resetCommerceTables,
  testDatabaseUrl,
  type TestProduct,
} from "@masar/db/test-support";
import {
  buildSnapshot,
  draftSettings,
  EMPTY_SLIDER,
  money,
  ok,
  SETTING_LOCALE,
  settingKey,
  type LegalSetting,
} from "@masar/domain";
import { expect, vi } from "vitest";
import type { CheckoutFormState } from "@/server/checkout/form-state";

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

export const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const digestOf = (value: unknown) => sha256Hex(JSON.stringify(value));
const author = () => ({ clubId, staffId, actor: staffActor(staffId), now: new Date() });

export function legalPage(body: string): LegalSetting {
  return {
    published: true,
    reviewed: true,
    updatedOn: "2026-09-01",
    intro: { ar: "", en: "" },
    sections: [{ heading: { ar: "قسم", en: "Section" }, body: { ar: body, en: body } }],
  };
}

/** يحفظ الصفحتين في المسودة كما تفعل اللوحة، بلا نشر. */
export async function draftLegal(terms: LegalSetting, returns: LegalSetting): Promise<void> {
  const rows = await listDraftEntries(testDb(), clubId);
  const token = (key: string) =>
    rows.find((row) => row.key === key)?.lockToken ?? ABSENT_LOCK_TOKEN;
  for (const [id, value] of [
    ["legal.terms", terms],
    ["legal.returns", returns],
  ] as const) {
    const key = settingKey(id);
    const saved = await saveDraftEntries(testDb(), {
      ...author(),
      target: id,
      changes: [{ key, locale: SETTING_LOCALE, value, lockToken: token(key) }],
    });
    expect(saved.ok).toBe(true);
  }
}

/** يحفظ الصفحتين وينشرهما إصدارًا. */
export async function publishLegal(terms: LegalSetting, returns: LegalSetting): Promise<void> {
  await draftLegal(terms, returns);
  const snapshotOf = (entries: readonly DraftRow[]) =>
    buildSnapshot(new Map(), EMPTY_SLIDER, draftSettings(entries).settings);
  const snapshot = snapshotOf(await listDraftEntries(testDb(), clubId));
  const published = await publishContent(testDb(), {
    ...author(),
    expectedDigest: digestOf(snapshot),
    expectedLatestId: (await latestRelease(testDb(), clubId))?.id ?? null,
    build: (current) => {
      const built = snapshotOf(current);
      return ok({
        snapshot: built,
        digest: digestOf(built),
        changedCount: 1,
        slider: EMPTY_SLIDER,
      });
    },
  });
  expect(published.ok).toBe(true);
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
