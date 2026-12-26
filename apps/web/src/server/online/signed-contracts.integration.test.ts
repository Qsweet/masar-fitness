import { randomBytes } from "node:crypto";
import { createOrder, markOrderPaid } from "@masar/db";
import { orderInput, testBuyer, testPhone, unwrap } from "@masar/db/test-support";
import { legalTextContent, parseBuyerName } from "@masar/domain";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { legalPage, sha256Hex } from "@/test/legal-publisher";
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
 * من يرى العقد الموقّع في جلسة يلا ستارت (القراران 180 و183): الاسم الكامل كُتب قبل إثبات البريد، فمن كتب بريد
 * غيره خطأً لا يظهر اسمه لصاحب البريد مهما كان طريق الربط، ويبقى له عقده بكوكي شرائه.
 */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.1") }));
vi.doMock("./throttle", () => ({ allowSignInClaim: () => Promise.resolve("allowed") }));

const { currentEnrollment, issueSessionForOrder, openLink, setPurchase } = await import("./auth");
const { openOtherEnrollment } = await import("./auth-actions");
const { issueActivationClaim, issueClaim } = await import("./claims");
const { memberContractOrderIds, readOwnContracts } = await import("./signed-contracts");

const DAY = 86_400_000;
const START = new Date("2027-02-01T09:00:00.000Z");
const at = (days: number) => new Date(START.getTime() + days * DAY);
const TOKEN_BYTES = 32;
const OWNER = "سارة العتيبي";
const STRANGER = "خالد المطيري";
const content = legalTextContent(legalPage("بند تجريبي"));
let next = 0;

/** بريد ورقما جوال لا يشتركان مع اختبار آخر. */
function people() {
  next += 2;
  return { email: `copy${String(next)}@example.test`, owner: next, stranger: next + 1 };
}

interface Purchase {
  readonly email: string;
  readonly phone: number;
  readonly signer: string;
  readonly day?: number;
  /** اشتراه بجلسة الحساب. */
  readonly accountOrderId?: string;
}

async function buy({ email, phone, signer, day = 0, accountOrderId }: Purchase) {
  const { slug, checkout, priceMinor } = openedProgram();
  const now = at(day);
  const publicToken = randomBytes(TOKEN_BYTES).toString("base64url");
  const input = orderInput(slug, priceMinor, {
    now,
    buyer: testBuyer(testPhone(phone)),
    digital: { ...checkout, email, ...(accountOrderId === undefined ? {} : { accountOrderId }) },
  });
  const signerName = unwrap(parseBuyerName(signer));
  const contract = { brand: "yalla", content, version: sha256Hex(content), signerName } as const;
  const { orderId } = unwrap(await createOrder(testDb(), { ...input, publicToken, contract }));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: priceMinor,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(testDb(), { orderId, payment, now, actor: "provider" }));
  return { orderId, publicToken };
}

const today = (day: number) => vi.setSystemTime(at(day));

/** صاحب البريد يفتح حسابه برابط وصله. */
async function signIn(email: string, day: number) {
  today(day);
  jar.clear();
  expect(await openLink((await issueClaim(email)) ?? "")).toBe(0);
}

/** أسماء الموقّعين كما تعرضها صفحة النسخ، ورابطها في الحساب من الطلبات نفسها. */
async function shownNames(): Promise<string[]> {
  const contracts = (await readOwnContracts()) ?? [];
  const member = await currentEnrollment();
  if (member === null) throw new Error("لا جلسة");
  expect(contracts.map(({ orderId }) => orderId).toSorted()).toEqual(
    (await memberContractOrderIds(member)).toSorted(),
  );
  return contracts.map(({ signerName }) => signerName).toSorted();
}

/** حساب مثبت، وشراء كتب غير صاحبه بريده. */
async function accountAndMistake() {
  const { email, owner, stranger } = people();
  const own = await buy({ email, phone: owner, signer: OWNER });
  await signIn(email, 1);
  const mistake = await buy({ email, phone: stranger, signer: STRANGER, day: 2 });
  today(3);
  return { email, owner, own, mistake };
}

async function expectStillTheirs(publicToken: string) {
  jar.clear();
  await setPurchase(publicToken);
  expect((await readOwnContracts())?.map(({ signerName }) => signerName)).toEqual([STRANGER]);
}

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(() => {
  jar.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: START });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("شراء عميل آخر كُتب عليه بريد صاحب الحساب", () => {
  it("رُبط بفتح رابط تفعيله: لا يظهر عقده لصاحب البريد، ويبقى لمشتريه", async () => {
    const { mistake } = await accountAndMistake();
    jar.clear();
    expect(await openLink((await issueActivationClaim(mistake.orderId))?.token ?? "")).toBe(1);
    expect((await currentEnrollment())?.accountOrderIds).toContain(mistake.orderId);
    expect(await shownNames()).toEqual([OWNER]);
    await expectStillTheirs(mistake.publicToken);
  });

  it("رُبط بضغطة «أضف المدة إلى اشتراكي»: مثله", async () => {
    const { mistake } = await accountAndMistake();
    await target(openOtherEnrollment(form({ order: mistake.orderId })));
    expect((await currentEnrollment())?.accountOrderIds).toContain(mistake.orderId);
    expect(await shownNames()).toEqual([OWNER]);
    await expectStillTheirs(mistake.publicToken);
  });

  it("رُبط من صفحة «اجمع المدد» بحساب مثبت: يظهر عقد الحساب وحده", async () => {
    const { email, owner, stranger } = people();
    await buy({ email, phone: owner, signer: OWNER });
    await signIn(email, 1);
    await buy({ email, phone: stranger, signer: STRANGER, day: 30 });
    today(80);
    jar.clear();
    expect(await openLink((await issueClaim(email)) ?? "", true)).toBe(1);
    expect(await shownNames()).toEqual([OWNER]);
  });

  it("صفحة «اجمع المدد» ولم يُثبت أي منهما: لا يُعرف لمن أيهما فلا يظهر عقد، وما جُدّد بعدها يظهر", async () => {
    const { email, owner, stranger } = people();
    await buy({ email, phone: owner, signer: OWNER });
    await buy({ email, phone: stranger, signer: STRANGER, day: 30 });
    today(80);
    expect(await openLink((await issueClaim(email)) ?? "", true)).toBe(1);
    expect(await shownNames()).toEqual([]);
    const accountOrderId = (await currentEnrollment())?.orderId ?? "";
    await buy({ email, phone: owner, signer: OWNER, day: 81, accountOrderId });
    today(81);
    expect(await shownNames()).toEqual([OWNER]);
  });
});

describe("ما يبقى ظاهرًا في الحساب", () => {
  it("شراء العميل نفسه رُبط لاحقًا، وتجديد بجلسة الحساب ولو بجوال آخر", async () => {
    const { email, owner, own } = await accountAndMistake();
    const later = await buy({ email, phone: owner, signer: OWNER, day: 3 });
    await target(openOtherEnrollment(form({ order: later.orderId })));
    const accountOrderId = own.orderId;
    const renewal = { email, phone: owner + 1000, signer: "نورة العتيبي", day: 4, accountOrderId };
    await buy(renewal);
    today(5);
    expect(await shownNames()).toEqual([OWNER, OWNER, "نورة العتيبي"].toSorted());
  });

  it("أول شراء على البريد يظهر لمن فتحه من بريده: لا علامة تفرق المشتري عن غيره (القرار 183)", async () => {
    const { email, stranger } = people();
    await buy({ email, phone: stranger, signer: STRANGER });
    await signIn(email, 1);
    expect(await shownNames()).toEqual([STRANGER]);
  });

  it("جلسة كوكي الشراء ترى طلبها وحده", async () => {
    const { email, owner } = people();
    const { orderId } = await buy({ email, phone: owner, signer: OWNER });
    expect(await issueSessionForOrder(orderId)).toBe(true);
    expect(await shownNames()).toEqual([OWNER]);
  });
});
