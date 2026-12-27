import { randomUUID } from "node:crypto";
import { createPaymentAttempt } from "@masar/db";
import { createTestStaff } from "@masar/db/test-support";
import { legalTextContent, legalTextVersion } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { legalPage, publishLegalPages, sha256Hex, type LegalPages } from "@/test/legal-publisher";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openedProgram,
  openProgram,
  payMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/**
 * توقيع عقد يلا ستارت (القرار 183): إجراء الشراء ونسخة المشترك بقاعدة حقيقية. مستقل عن عقد النادي. الترتيب
 * مقصود: القاعدة تبدأ بلا إصدار.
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
const { currentContract } = await import("../contract/current");
const { readOwnContracts } = await import("./signed-contracts");
const { runDigitalDispatch } = await import("./delivery");
const { issueSessionForOrder } = await import("./auth");

const PAYMENT = "/online/payment";
const MAIL_URL = "https://api.resend.com/emails";
const CONTRACT = legalPage("بند يلا ستارت التجريبي");
const SIGNATURE = "ريم الحربي";
const mails: string[] = [];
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
    name: "مشترية من الاختبار",
    email: `buyer${String(mobile)}@example.test`,
    mobile: `05${String(mobile).padStart(8, "0")}`,
    coupon: "",
    adult: "yes",
    agreement: "yes",
    ...overrides,
  };
}
const buy = (fields: Readonly<Record<string, string>>) =>
  buyOnline(initialOnlineCheckout(null), form(fields));
const orderOf = (idem: string) =>
  testDb().order.findUnique({ where: { idempotencyKey: idem }, include: { contract: true } });

async function signed() {
  const document = await currentContract("yalla");
  if (document === null) throw new Error("العقد غير منشور");
  return { signature: SIGNATURE, contractConsent: "yes", contractVersion: document.version };
}

async function boughtOrderId(overrides: Readonly<Record<string, string>>): Promise<string> {
  const fields = submission(overrides);
  expect(await target(buy(fields))).toBe(PAYMENT);
  return (await orderOf(fields.idem))?.id ?? "";
}

beforeAll(async () => {
  await openProgram();
  vi.stubEnv("ONLINE_SALES_ENABLED", "yes");
  vi.stubEnv("ONLINE_MAIL_URL", MAIL_URL);
  vi.stubEnv("ONLINE_MAIL_TOKEN", "mail-fixture");
  vi.stubGlobal("fetch", (_url: string, init: { readonly body: string }) => {
    mails.push(init.body);
    return Promise.resolve(new Response("{}", { status: 200 }));
  });
  const { clubId } = openedProgram();
  await testDb().club.update({ where: { id: clubId }, data: { createdAt: new Date(0) } });
  staffId = (await createTestStaff(testDb(), clubId)).id;
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await closeProgram();
});
beforeEach(() => {
  jar.clear();
});

describe("عقد يلا ستارت مستقل", () => {
  it("نشر عقد النادي وحده لا يطلب توقيعًا في يلا ستارت", async () => {
    await publish({ "legal.contract": legalPage("بند النادي") });
    expect(await currentContract("yalla")).toBeNull();
    const fields = submission();
    expect(await target(buy(fields))).toBe(PAYMENT);
    expect((await orderOf(fields.idem))?.contract).toBeNull();
  });

  it("بعد نشره: بلا توقيع لا طلب، وما كُتب يعود", async () => {
    await publish({ "legal.yallaContract": CONTRACT });
    const opened = submission();
    expect(await buy(opened)).toMatchObject({
      contractErrors: { contract: "contract.text_changed" },
      values: { name: opened.name },
    });
    const { contractVersion } = await signed();
    const unsigned = submission({ contractVersion, signature: "ريم" });
    expect(await buy(unsigned)).toMatchObject({
      contractErrors: {
        signature: "contract.signature_required",
        contract: "contract.consent_required",
      },
      values: { signature: "ريم" },
    });
    expect(await orderOf(opened.idem)).toBeNull();
    expect(await orderOf(unsigned.idem)).toBeNull();
  });

  it("موقّع: نصه وعلامته محفوظان، والموافقة الأخرى ما زالت شرطًا", async () => {
    const unticked = Object.fromEntries(
      Object.entries(submission(await signed())).filter(([name]) => name !== "agreement"),
    );
    expect(await buy(unticked)).toMatchObject({ problem: "required", contractErrors: {} });
    const orderId = await boughtOrderId(await signed());
    const [own] = (await readOwnContracts()) ?? [];
    expect(own).toMatchObject({
      orderId,
      brand: "yalla",
      signerName: SIGNATURE,
      content: legalTextContent(CONTRACT),
      version: legalTextVersion(CONTRACT, sha256Hex),
    });
  });
});

describe("نموذج طلبه قائم عاد بتوقيع آخر", () => {
  const start = (orderId: string) =>
    createPaymentAttempt(testDb(), {
      orderId,
      provider: "test",
      providerMode: "test",
      minPaymentMinutes: 1,
      now: new Date(),
    });

  it.each([
    ["يُدفع الآن", start],
    ["مدفوع", payMember],
  ])("والطلب %s: حالته بتنبيهها، بلا طلب ثانٍ، ومن متصفح أُغلق وفُتح", async (_state, prepare) => {
    const fields = submission(await signed());
    expect(await target(buy(fields))).toBe(PAYMENT);
    const orderId = (await orderOf(fields.idem))?.id ?? "";
    await prepare(orderId);
    const orders = await testDb().order.count();
    jar.clear();
    const again = { ...fields, signature: "ريم الحربى" };
    expect(await target(buy(again))).toBe(`${PAYMENT}?notice=signed_before`);
    expect(await target(buy({ ...again, contractVersion: "" }))).toBe(
      `${PAYMENT}?notice=signed_before`,
    );
    expect(await testDb().order.count()).toBe(orders);
    const [own] = (await readOwnContracts()) ?? [];
    expect(own).toMatchObject({ orderId, signerName: SIGNATURE });
  });

  it("ولا دفع بدأ: يعود إلى الصفحة برسالة تغيّر البيانات كما كان", async () => {
    const fields = submission(await signed());
    expect(await target(buy(fields))).toBe(PAYMENT);
    expect(await target(buy({ ...fields, signature: "ريم الحربى" }))).toBe(
      "/online?notice=conflict",
    );
  });
});

describe("نسخة المشترك", () => {
  it("بلا كوكي ولا جلسة: لا شيء، وكل مشترٍ يرى نسخته وحدها", async () => {
    expect(await readOwnContracts()).toBeNull();
    const first = await boughtOrderId(await signed());
    jar.clear();
    const second = await boughtOrderId(await signed());
    const seen = (await readOwnContracts())?.map(({ orderId }) => orderId);
    expect(seen).toEqual([second]);
    expect(seen).not.toContain(first);
  });

  it("جلسة الحساب تراها بلا كوكي الشراء، ورسالة التفعيل تحمل رابطها بلا الاسم", async () => {
    const orderId = await boughtOrderId({ ...(await signed()) });
    await payMember(orderId);
    jar.clear();
    expect(await issueSessionForOrder(orderId)).toBe(true);
    expect((await readOwnContracts())?.map((own) => own.orderId)).toEqual([orderId]);
    mails.length = 0;
    await runDigitalDispatch();
    const mail = mails.find((body) => body.includes(orderId));
    expect(mail).toContain(`/online/signed-contract?order=${orderId}`);
    expect(mail).not.toContain(SIGNATURE);
  });

  it("طلب بلا عقد: رسالته كما كانت", async () => {
    await publish({ "legal.yallaContract": { ...CONTRACT, published: false } });
    const orderId = await boughtOrderId({});
    await payMember(orderId);
    mails.length = 0;
    await runDigitalDispatch();
    expect(mails).toHaveLength(1);
    expect(mails[0]).not.toContain("signed-contract");
    expect(await readOwnContracts()).toEqual([]);
  });
});
