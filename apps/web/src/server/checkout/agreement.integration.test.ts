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
  legalTextVersion,
  ok,
  SETTING_LOCALE,
  settingKey,
  type LegalSetting,
} from "@masar/domain";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CheckoutFormState } from "./form-state";

/**
 * موافقة الشراء من النموذج إلى صف الطلب (القرار 161) بقاعدة حقيقية ومحتوى منشور حقيقي: إجراء الشراء
 * نفسه يقرأ الإصدار المنشور ويكتب الطلب. المحاكى حدود Next وحدها (التحويل والكوكي والحد).
 */
const PRICE = 100_000;
const REDIRECT = "NEXT_REDIRECT";
let db: Db;

vi.doMock("@/server/db", () => ({ getDb: () => db }));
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
vi.doMock("./throttle", () => ({
  allowSubmitForMobile: () => true,
  allowSubmitFromIp: () => true,
  requestIp: () => Promise.resolve("203.0.113.1"),
}));

const { submitCheckout } = await import("./actions");
const { initialCheckoutState } = await import("./form-state");
const { money } = await import("@masar/domain");

const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function legalPage(body: string): LegalSetting {
  return {
    published: true,
    reviewed: true,
    updatedOn: "2026-09-01",
    intro: { ar: "", en: "" },
    sections: [{ heading: { ar: "قسم", en: "Section" }, body: { ar: body, en: body } }],
  };
}

const TERMS = legalPage("نص الشروط");
const TERMS_EDITED = legalPage("نص الشروط بعد التعديل");
const RETURNS = legalPage("نص سياسة الاسترجاع");

let clubId: string;
let staffId: string;
let plan: TestProduct;
let phone = 700;

const digestOf = (value: unknown) => sha256Hex(JSON.stringify(value));

/** يحفظ الصفحتين في المسودة وينشرهما إصدارًا، كما تفعل اللوحة. */
async function publishLegal(terms: LegalSetting, returns: LegalSetting): Promise<void> {
  const who = { clubId, staffId, actor: staffActor(staffId), now: new Date() };
  const rows = await listDraftEntries(db, clubId);
  const token = (key: string) =>
    rows.find((row) => row.key === key)?.lockToken ?? ABSENT_LOCK_TOKEN;
  for (const [id, value] of [
    ["legal.terms", terms],
    ["legal.returns", returns],
  ] as const) {
    const key = settingKey(id);
    const saved = await saveDraftEntries(db, {
      ...who,
      target: id,
      changes: [{ key, locale: SETTING_LOCALE, value, lockToken: token(key) }],
    });
    expect(saved.ok).toBe(true);
  }
  const snapshotOf = (entries: readonly DraftRow[]) =>
    buildSnapshot(new Map(), EMPTY_SLIDER, draftSettings(entries).settings);
  const snapshot = snapshotOf(await listDraftEntries(db, clubId));
  const published = await publishContent(db, {
    ...who,
    expectedDigest: digestOf(snapshot),
    expectedLatestId: (await latestRelease(db, clubId))?.id ?? null,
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

function form(overrides: Record<string, string> = {}): {
  state: CheckoutFormState;
  data: FormData;
} {
  const idempotencyKey = randomUUID();
  phone += 1;
  const data = new FormData();
  const fields = {
    name: "عميل اختبار",
    mobile: `05${String(phone).padStart(8, "0")}`,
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
  return { state: { ...initialCheckoutState(money(PRICE), "ar", null), idempotencyKey }, data };
}

/** يرسل النموذج ويرجع صف الطلب الذي أُنشئ بمفتاحه. */
async function order(overrides: Record<string, string> = {}) {
  const { state, data } = form(overrides);
  await expect(submitCheckout(state, data)).rejects.toThrow(REDIRECT);
  return db.order.findUniqueOrThrow({ where: { idempotencyKey: state.idempotencyKey } });
}

beforeAll(async () => {
  db = createDb(testDatabaseUrl());
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
  // الموقع يقرأ محتوى أقدم نادٍ، وقاعدة الاختبار المشتركة قد تحمل ناديًا تجريبيًا أقدم
  await db.club.update({ where: { id: clubId }, data: { createdAt: new Date(0) } });
  staffId = (await createTestStaff(db, clubId)).id;
  plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 1 });
});

afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

describe("موافقة الشراء من النموذج إلى الطلب", () => {
  it("الشروط غير منشورة: الطلب يُنشأ بلا موافقة مسجلة ولو وصلت علامتها", async () => {
    for (const overrides of [{}, { agreement: "yes" }]) {
      expect(await order(overrides)).toMatchObject({
        termsAcceptedAt: null,
        termsVersion: null,
        returnsVersion: null,
      });
    }
  });

  it("منشورة وبلا علامة: يُرفض النموذج ولا يُكتب طلب ولا عميل", async () => {
    await publishLegal(TERMS, RETURNS);
    const before = { orders: await db.order.count(), customers: await db.customer.count() };
    const { state, data } = form();
    const result = await submitCheckout(state, data);
    expect(result.errors).toEqual({ agreement: "checkout.agreement_required" });
    expect(await db.order.count({ where: { idempotencyKey: state.idempotencyKey } })).toBe(0);
    expect({ orders: await db.order.count(), customers: await db.customer.count() }).toEqual(
      before,
    );
  });

  it("منشورة ومعها العلامة: وقت الخادم ونسختا النصين المنشورين، لا ما يرسله المتصفح", async () => {
    const started = Date.now();
    const row = await order({
      agreement: "yes",
      termsVersion: "forged",
      returnsVersion: "forged",
      termsAcceptedAt: "2020-01-01T00:00:00.000Z",
    });
    expect(row.termsVersion).toBe(legalTextVersion(TERMS, sha256Hex));
    expect(row.returnsVersion).toBe(legalTextVersion(RETURNS, sha256Hex));
    expect(row.termsAcceptedAt).toEqual(row.createdAt);
    expect(row.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(started);
    expect(row.termsAcceptedAt?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("إعادة نشر الشروط بنص آخر: الطلب التالي بنسخة جديدة، والسابق كما خُتم", async () => {
    const first = await order({ agreement: "yes" });
    await publishLegal(TERMS_EDITED, RETURNS);
    const second = await order({ agreement: "yes" });
    expect(second.termsVersion).toBe(legalTextVersion(TERMS_EDITED, sha256Hex));
    expect(second.termsVersion).not.toBe(first.termsVersion);
    expect(second.returnsVersion).toBe(first.returnsVersion);
    const kept = await db.order.findUniqueOrThrow({ where: { id: first.id } });
    expect(kept.termsVersion).toBe(legalTextVersion(TERMS, sha256Hex));
  });

  it("إخفاء إحدى الصفحتين: الموافقة لم تعد مطلوبة، والطلب بلا موافقة مسجلة", async () => {
    await publishLegal({ ...TERMS_EDITED, published: false }, RETURNS);
    expect(await order()).toMatchObject({ termsAcceptedAt: null, termsVersion: null });
  });
});
