import { randomUUID } from "node:crypto";
import { createTestStaff } from "@masar/db/test-support";
import { legalTextVersion, snapshotSettings } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { legalPage, publishLegalPages, sha256Hex, type LegalPages } from "@/test/legal-publisher";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openedProgram,
  openProgram,
  target,
  testDb,
} from "@/test/online-member-harness";

/**
 * موافقة مشتري يلا ستارت على صفحتيها (القرار 177): إجراء الشراء نفسه بقاعدة حقيقية ومحتوى منشور حقيقي.
 * القاعدة تبدأ بلا إصدار، فالحالة الأولى «غير منشورتين»؛ الترتيب مقصود.
 */
mockRuntime();
vi.doMock("@/server/env", () => ({
  getEnv: () => ({
    SITE_URL: "http://127.0.0.1:3100",
    YALLA_START_DOMAIN: null,
    PAYMENTS: { mode: "test" },
  }),
}));
vi.doMock("../checkout/throttle", () => ({
  allowSubmitForMobile: () => true,
  allowSubmitFromIp: () => true,
  requestIp: () => Promise.resolve("203.0.113.1"),
}));
vi.doMock("../tracking/stamp-order", () => ({ stampOrderTracking: () => Promise.resolve() }));

const { buyOnline } = await import("./purchase-actions");
const { initialOnlineCheckout } = await import("./checkout-state");
const { currentYallaAgreement } = await import("./legal");

const PAYMENT = "/online/payment";
const TERMS = legalPage("نص شروط يلا ستارت");
const TERMS_NEXT = legalPage("نص شروط يلا ستارت بعد التعديل");
const RETURNS = legalPage("نص سياسة استرداد يلا ستارت");
const version = (page: typeof TERMS) => legalTextVersion(page, sha256Hex);
let staffId = "";
let mobile = 0;

const publish = (pages: LegalPages) =>
  publishLegalPages({ db: testDb(), clubId: openedProgram().clubId, staffId }, pages);

function submission(overrides: Readonly<Record<string, string>> = {}) {
  const { slug, checkout, priceMinor } = openedProgram();
  mobile += 1;
  return {
    slug,
    version: checkout.versionId,
    terms: checkout.termsVersion,
    idem: randomUUID(),
    amount: String(priceMinor),
    name: "مشترٍ من الاختبار",
    email: "buyer@example.test",
    mobile: `05${String(mobile).padStart(8, "0")}`,
    coupon: "",
    adult: "yes",
    ...overrides,
  };
}
const buy = (fields: Readonly<Record<string, string>>) =>
  buyOnline(initialOnlineCheckout(null), form(fields));
const orderOf = (idem: string) =>
  testDb().order.findUnique({
    where: { idempotencyKey: idem },
    include: { digitalEnrollment: true },
  });

/** الموافقة كما ترسلها الصفحة المعروضة الآن. */
async function agreed() {
  const seen = await currentYallaAgreement();
  if (seen === null) throw new Error("الصفحتان غير منشورتين");
  return { agreement: "yes", legalTerms: seen.termsVersion, legalReturns: seen.returnsVersion };
}

beforeAll(async () => {
  await openProgram();
  vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
  vi.stubEnv("ONLINE_MAIL_URL", "https://mail.example/send");
  vi.stubEnv("ONLINE_MAIL_TOKEN", "mail-fixture");
  const { clubId } = openedProgram();
  // الموقع يقرأ محتوى أقدم نادٍ، وقاعدة الاختبار قد تحمل ناديًا أقدم
  await testDb().club.update({ where: { id: clubId }, data: { createdAt: new Date(0) } });
  staffId = (await createTestStaff(testDb(), clubId)).id;
});
afterAll(closeProgram);
beforeEach(() => {
  jar.clear();
});

describe("قبل نشر الصفحتين", () => {
  it("الشراء يعمل بالموافقة على ما هو معروض، ولا يُسجَّل قبول صفحة غير منشورة", async () => {
    expect(await currentYallaAgreement()).toBeNull();
    const fields = submission({ agreement: "yes" });
    expect(await target(buy(fields))).toBe(PAYMENT);
    const order = await orderOf(fields.idem);
    expect(order).toMatchObject({
      termsAcceptedAt: null,
      termsVersion: null,
      returnsVersion: null,
    });
    // شروط البرنامج المعروضة في صفحة الدفع نفسها مقبولة بنسختها ووقتها
    expect(order?.digitalEnrollment?.termsAcceptedAt).toEqual(order?.createdAt);
  });

  it("بلا علامة الموافقة: الخادم يرفض ويعيد ما كُتب، ولا طلب", async () => {
    const fields = submission({ coupon: "VIP" });
    const state = await buy({ ...fields, coupon: "" });
    expect(state).toMatchObject({ problem: "required", versions: null });
    expect(state.values).toEqual({
      name: fields.name,
      email: fields.email,
      mobile: fields.mobile,
      coupon: "",
      adult: true,
      signature: "",
    });
    expect(await orderOf(fields.idem)).toBeNull();
  });

  it("صفحة واحدة منشورة لا تكفي: لا تُطلب الموافقة عليها ولا تُسجَّل", async () => {
    await publish({ "legal.yallaTerms": TERMS });
    expect(await currentYallaAgreement()).toBeNull();
  });
});

describe("بعد نشر الصفحتين", () => {
  it("نموذج فُتح قبل النشر: تُطلب الموافقة على الصفحتين بلا ضياع البيانات", async () => {
    await publish({ "legal.yallaReturns": RETURNS });
    const fields = submission({ agreement: "yes" });
    const state = await buy(fields);
    expect(state).toMatchObject({
      problem: "changed",
      versions: { termsVersion: version(TERMS), returnsVersion: version(RETURNS) },
      values: { name: fields.name, mobile: fields.mobile },
    });
    expect(await orderOf(fields.idem)).toBeNull();
  });

  it("الطلب يختم نسختي النصين ووقت الموافقة", async () => {
    const fields = submission(await agreed());
    expect(await target(buy(fields))).toBe(PAYMENT);
    const order = await orderOf(fields.idem);
    expect(order).toMatchObject({
      termsVersion: version(TERMS),
      returnsVersion: version(RETURNS),
    });
    expect(order?.termsAcceptedAt).toEqual(order?.createdAt);
  });

  it("النسختان بلا العلامة، ونسخة مختلقة: مرفوضتان", async () => {
    const { legalTerms, legalReturns } = await agreed();
    const unticked = submission({ legalTerms, legalReturns });
    expect(await buy(unticked)).toMatchObject({ problem: "required" });
    const forged = submission({ ...(await agreed()), legalTerms: "f".repeat(64) });
    expect(await buy(forged)).toMatchObject({ problem: "changed" });
    expect(await orderOf(unticked.idem)).toBeNull();
    expect(await orderOf(forged.idem)).toBeNull();
  });

  it("نُشر نص آخر والنموذج مفتوح: يُسأل من جديد، ثم يُختم النص الجديد، والطلب السابق كما هو", async () => {
    const earlier = submission(await agreed());
    expect(await target(buy(earlier))).toBe(PAYMENT);
    const open = submission(await agreed());
    await publish({ "legal.yallaTerms": TERMS_NEXT });
    expect(await buy(open)).toMatchObject({
      problem: "changed",
      versions: { termsVersion: version(TERMS_NEXT) },
    });
    expect(await target(buy({ ...open, ...(await agreed()) }))).toBe(PAYMENT);
    expect((await orderOf(open.idem))?.termsVersion).toBe(version(TERMS_NEXT));
    // إعادة إرسال نموذج طلبه قائم تعود إليه بموافقته الأولى
    const count = await testDb().order.count();
    expect(await target(buy(earlier))).toBe(PAYMENT);
    expect(await testDb().order.count()).toBe(count);
    expect((await orderOf(earlier.idem))?.termsVersion).toBe(version(TERMS));
  });

  it("النص الذي وافق عليه المشتري يُستعاد بنصه من سجل الإصدارات بعد تغييره", async () => {
    const releases = await testDb().contentRelease.findMany({
      where: { clubId: openedProgram().clubId },
    });
    const accepted = releases
      .map((release) => snapshotSettings(release.snapshot).settings.get("legal.yallaTerms"))
      .find((page) => page !== undefined && version(page as typeof TERMS) === version(TERMS));
    expect(accepted).toEqual(TERMS);
    await expect(
      testDb().contentRelease.deleteMany({ where: { clubId: openedProgram().clubId } }),
    ).rejects.toThrow();
  });

  it("أُخفيت صفحة والنموذج مفتوح: تُطلب الموافقة على ما بقي معروضًا", async () => {
    const open = submission(await agreed());
    await publish({ "legal.yallaReturns": { ...RETURNS, published: false } });
    expect(await buy(open)).toMatchObject({ problem: "changed", versions: null });
  });
});
