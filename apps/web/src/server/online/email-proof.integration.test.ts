import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openProgram,
  payMember,
  pendingMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/**
 * كوكي الشراء يثبت الدفع لا البريد (القرار 180، الدفعة 1): من كتب بريد غيره لا يقرأ ما يكتبه صاحب البريد.
 * قاعدة وتشفير حقيقيان، وكل متصفح علبة كوكيات مستقلة.
 */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.1") }));
vi.doMock("./throttle", () => ({
  allowSignInClaim: () => Promise.resolve("allowed"),
  allowSignInLink: () => Promise.resolve("allowed"),
}));

const { claimSession, currentEnrollment, issueSessionForOrder, setPurchase } =
  await import("./auth");
const { activate, enterAfterPayment, openOtherEnrollment } = await import("./auth-actions");
const { issueActivationClaim, issueClaim, issuePurchaseLink } = await import("./claims");
const { otherEnrollments } = await import("./email-proof");
const { readAccountPortal, readMeasurements, readPortal } = await import("./portal");
const { updatePersonalProfile } = await import("./portal-actions");
const { digestToken, protect, randomToken } = await import("./vault");

const SESSION_COOKIE = "masar_online_session";
const SIGN_IN = "/online/sign-in";
const RACES = 12;
const LINK_RACES = 40;
const LINK_MS = 900_000;

type Browser = Map<string, string>;
const newBrowser = (): Browser => new Map<string, string>();

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(() => {
  jar.clear();
});

/** يبدّل علبة الكوكيات إلى متصفح آخر، ويحفظ ما كُتب فيه بعد العمل. */
async function as<T>(browser: Browser, work: () => Promise<T>): Promise<T> {
  jar.clear();
  for (const [name, value] of browser) jar.set(name, value);
  try {
    return await work();
  } finally {
    browser.clear();
    for (const [name, value] of jar) browser.set(name, value);
  }
}

async function purchase(browser: Browser, email?: string) {
  const member = await pendingMember(email);
  await payMember(member.orderId);
  await as(browser, () => setPurchase(member.publicToken));
  return member;
}

const enterWithCookie = (browser: Browser) => as(browser, () => target(enterAfterPayment()));
const opened = (browser: Browser) =>
  as(browser, async () => (await currentEnrollment())?.orderId ?? null);
const openLink = (browser: Browser, token: string | null | undefined) =>
  as(browser, () => claimSession(token ?? ""));

describe("شراء ببريد كتبه غير صاحبه", () => {
  it("المشتري لا يقرأ ما يكتبه صاحب البريد: جلسته تنتهي وكوكيه لا يفتح", async () => {
    const [buyer, owner] = [newBrowser(), newBrowser()] as const;
    const { orderId } = await purchase(buyer);
    expect(await enterWithCookie(buyer)).toBe("/online/today");
    expect(await opened(buyer)).toBe(orderId);

    // رسالة التفعيل تصل إلى صاحب البريد فيفتحها ويكتب بياناته
    expect(await openLink(owner, (await issueActivationClaim(orderId))?.token)).toBe(true);
    await as(owner, () =>
      target(updatePersonalProfile(form({ gender: "female", femaleStage: "pregnant" }))),
    );
    const recordedOn = "2026-12-26";
    await testDb().digitalMeasure.create({
      data: { orderId, recordedOn, sealedValue: protect(71, `weight:${orderId}:${recordedOn}`) },
    });
    const seen = await as(owner, readAccountPortal);
    expect(seen.meta.femaleStage).toBe("pregnant");
    expect(await readMeasurements(seen.enrollment.orderId)).toEqual([{ day: recordedOn, kg: 71 }]);

    // جلسته المفتوحة، ثم كوكي الشراء، ثم رابط عبور صدر له قبل الإثبات أو بعده
    for (const read of [readAccountPortal, readPortal]) {
      expect(await as(buyer, () => target(read()))).toBe(SIGN_IN);
    }
    expect(await enterWithCookie(buyer)).toBe(SIGN_IN);
    expect(await openLink(buyer, await issuePurchaseLink(orderId))).toBe(false);
    expect(await opened(buyer)).toBeNull();
    expect(await opened(owner)).toBe(orderId);
  });

  it("جلسة من الكود السابق بلا علامة بريد تنتهي أيضًا، وجلسات البريد على أجهزة أخرى تبقى", async () => {
    const [old, phone, laptop] = [newBrowser(), newBrowser(), newBrowser()] as const;
    const { orderId, email } = await purchase(old);
    await as(old, () => issueSessionForOrder(orderId));
    expect(await openLink(phone, await issueClaim(email))).toBe(true);
    expect(await openLink(laptop, await issueClaim(email))).toBe(true);
    expect(await opened(old)).toBeNull();
    expect(await opened(phone)).toBe(orderId);
    expect(await opened(laptop)).toBe(orderId);
  });

  it("جلسة صدرت قبل هذا الكود على اشتراك فُتح بالبريد: لا تُقبل من لحظة نشره", async () => {
    const stranger = newBrowser();
    const { orderId, email } = await purchase(stranger);
    await enterWithCookie(stranger);
    // ما كتبه الكود السابق: رابط البريد مستهلك، وجلسة الكوكي باقية
    await issueClaim(email);
    await testDb().digitalAuthProof.updateMany({
      where: { orderId, purpose: "claim" },
      data: { consumedAt: new Date() },
    });
    expect(await opened(stranger)).toBeNull();
    // إجراء الدعم في DEPLOYMENT.md: حذف الإثبات القديم وحده يعيد الجلسة نفسها
    await testDb().digitalAuthProof.deleteMany({ where: { orderId, purpose: "claim" } });
    expect(await opened(stranger)).toBe(orderId);
  });

  it("رابط صدر ولم يُفتح لا يثبت شيئًا: المشتري يبقى داخلًا ولو أُلغي الرابط", async () => {
    const buyer = newBrowser();
    const { orderId, email } = await purchase(buyer);
    const first = await issueClaim(email);
    expect(await issueClaim(email)).not.toBeNull();
    expect(await openLink(newBrowser(), first)).toBe(false);
    expect(await enterWithCookie(buyer)).toBe("/online/today");
    expect(await opened(buyer)).toBe(orderId);
  });

  it("رابط العبور من مضيف النادي مرة واحدة، ولا يُعدّ إثبات بريد", async () => {
    const buyer = newBrowser();
    const { orderId } = await purchase(buyer);
    const link = await issuePurchaseLink(orderId);
    expect(await openLink(buyer, link)).toBe(true);
    expect(await openLink(newBrowser(), link)).toBe(false);
    expect(await enterWithCookie(buyer)).toBe("/online/today");
    expect((await as(buyer, currentEnrollment))?.sessionByEmail).toBe(false);
  });

  it("سباق الدخول بالكوكي مع فتح الرابط: لا تبقى جلسة كوكي بعد الإثبات", async () => {
    for (let race = 0; race < RACES; race += 1) {
      const { orderId, email } = await purchase(newBrowser());
      const token = (await issueClaim(email)) ?? "";
      const enter = () => issueSessionForOrder(orderId);
      const [, linked] = await Promise.all([enter(), claimSession(token), enter()]);
      expect(linked).toBe(true);
      const where = { orderId, purpose: "session" };
      const rows = await testDb().digitalAuthProof.findMany({ where });
      expect(rows.map((row) => row.consumedAt === null)).toEqual([false]);
    }
  });
});

/** رابط كما كتبه الكود السابق: بصمة الرمز بلا نطاق، للبريد وللعبور من مضيف النادي معًا. */
async function oldImageLink(orderId: string): Promise<string> {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + LINK_MS);
  await testDb().digitalAuthProof.create({
    data: { digest: digestToken(token), orderId, purpose: "claim", expiresAt },
  });
  return token;
}

describe("رابط صدر قبل النشر بأقل من 15 دقيقة", () => {
  it("رابط العبور القديم لا يثبت البريد: لا جلسة، ولا وصول إلى اشتراك صاحب البريد", async () => {
    const [owner, stranger] = [newBrowser(), newBrowser()] as const;
    const own = await purchase(owner);
    const typed = await purchase(stranger, own.email);
    const link = await oldImageLink(typed.orderId);
    expect(await openLink(stranger, link)).toBe(false);
    expect(await opened(stranger)).toBeNull();
    const proofs = await testDb().digitalAuthProof.findMany({ where: { orderId: typed.orderId } });
    expect(proofs.map((row) => [row.purpose, row.consumedAt])).toEqual([["claim", null]]);
    // كوكي الشراء يبقى يفتح شراءه هو
    expect(await enterWithCookie(stranger)).toBe("/online/today");
    expect((await as(stranger, currentEnrollment))?.sessionByEmail).toBe(false);
  });

  it("الصفحة تقول إن الرابط قديم ويُطلب غيره، والرابط الجديد يعمل", async () => {
    const [browser, buyer] = [newBrowser(), newBrowser()] as const;
    const { orderId, email } = await purchase(buyer);
    const press = (proof: string) => as(browser, () => target(activate(form({ proof }))));
    expect(await press(await oldImageLink(orderId))).toBe(`${SIGN_IN}?notice=link_renewed`);
    expect(await press(randomToken())).toBe(`${SIGN_IN}?notice=expired`);
    expect(await press((await issueClaim(email)) ?? "")).toBe("/online/today");
  });
});

describe("فتح الرابط أثناء إصدار غيره", () => {
  it("لا تشابك أقفال: كل العمليات تنجح", async () => {
    const { orderId, email } = await purchase(newBrowser());
    const failures: string[] = [];
    const watch = (work: Promise<unknown>) =>
      work.catch((error: unknown) => failures.push(String(error)));
    for (let race = 0; race < LINK_RACES; race += 1) {
      const token = (await issueActivationClaim(orderId))?.token ?? "";
      await Promise.all([
        watch(claimSession(token)),
        watch(issueClaim(email)),
        watch(issueClaim(email)),
      ]);
    }
    expect(failures).toEqual([]);
  });
});

describe("بريد عليه أكثر من شراء", () => {
  it("المثبت الساري يفتحه رابط البريد، والشراء الأحدث يبقى لمشتريه", async () => {
    const [owner, stranger] = [newBrowser(), newBrowser()] as const;
    const own = await purchase(owner);
    expect(await openLink(owner, await issueClaim(own.email))).toBe(true);
    const typed = await purchase(stranger, own.email);
    expect(await enterWithCookie(stranger)).toBe("/online/today");

    const again = newBrowser();
    expect(await openLink(again, await issueClaim(own.email))).toBe(true);
    expect(await opened(again)).toBe(own.orderId);
    expect(await opened(stranger)).toBe(typed.orderId);
  });

  it("لا شيء مثبت بعد: الأقدم لا الأحدث", async () => {
    const own = await purchase(newBrowser());
    await purchase(newBrowser(), own.email);
    const browser = newBrowser();
    await openLink(browser, await issueClaim(own.email));
    expect(await opened(browser)).toBe(own.orderId);
  });

  it("صاحب البريد يصل إلى شرائه الثاني من حسابه، ثم يفتحه الرابط، وينتهي دخول الكوكي إليه", async () => {
    const [owner, device] = [newBrowser(), newBrowser()] as const;
    const first = await purchase(newBrowser());
    const second = await purchase(device, first.email);
    // شراء سبق التجديد المتصل (القرار 180، الدفعة 2): بلا صف في جدول التجديدات، فيبقى اشتراكًا مستقلًا
    await testDb().digitalRenewal.delete({ where: { orderId: second.orderId } });
    await enterWithCookie(device);
    await openLink(owner, await issueClaim(first.email));
    const member = await as(owner, currentEnrollment);
    if (!member) throw new Error("fixture");
    expect((await otherEnrollments(member)).map((row) => row.orderId)).toEqual([second.orderId]);

    const pick = form({ order: second.orderId });
    expect(await as(owner, () => target(openOtherEnrollment(pick)))).toBe("/online/account");
    expect(await opened(owner)).toBe(second.orderId);
    expect(await opened(device)).toBeNull();
    const again = newBrowser();
    await openLink(again, await issueClaim(first.email));
    expect(await opened(again)).toBe(second.orderId);
  });

  it("جلسة الكوكي لا ترى اشتراكات البريد الأخرى ولا تنتقل إليها، ولا أحد إلى بريد غيره", async () => {
    const [stranger, owner] = [newBrowser(), newBrowser()] as const;
    const own = await purchase(newBrowser());
    const typed = await purchase(stranger, own.email);
    await enterWithCookie(stranger);
    const member = await as(stranger, currentEnrollment);
    if (!member) throw new Error("fixture");
    expect(await otherEnrollments(member)).toEqual([]);
    const jump = (browser: Browser, order: string) =>
      as(browser, () => target(openOtherEnrollment(form({ order }))));
    expect(await jump(stranger, own.orderId)).toContain("notice=unavailable");
    expect(await opened(stranger)).toBe(typed.orderId);

    const other = await purchase(newBrowser());
    await openLink(owner, await issueClaim(own.email));
    expect(await jump(owner, other.orderId)).toContain("notice=unavailable");
    expect(owner.has(SESSION_COOKIE)).toBe(true);
    expect(await opened(owner)).toBe(own.orderId);
  });
});
