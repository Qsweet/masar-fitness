import { randomUUID } from "node:crypto";
import { digitalFreezeMs } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { MAN, WOMAN } from "@/test/health-screening-fixtures";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openedProgram,
  openProgram,
  paidMember,
  payMember,
  pendingMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** تجديد المشترك من حسابه، وضم شراء كُتب بلا جلسة بعد إثبات البريد (القرار 180، الدفعة 2). */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({
  allowSubmitForMobile: () => true,
  allowSubmitFromIp: () => true,
  requestIp: () => Promise.resolve("203.0.113.1"),
}));
vi.doMock("./throttle", () => ({ allowSignInClaim: () => Promise.resolve("allowed") }));
vi.doMock("./config", async (load) => ({
  ...(await load<object>()),
  onlineSalesOpen: () => true,
}));
vi.doMock("../tracking/stamp-order", () => ({ stampOrderTracking: () => Promise.resolve() }));

const { currentEnrollment, issueSessionForOrder, readPurchase, setPurchase } =
  await import("./auth");
const { activate, enterAfterPayment, openOtherEnrollment } = await import("./auth-actions");
const { issueActivationClaim, issueClaim } = await import("./claims");
const { initialOnlineCheckout } = await import("./checkout-state");
const { otherEnrollments } = await import("./email-proof");
const { readMeasurements, readPortal } = await import("./portal");
const { activityAction, eraseProfile } = await import("./portal-actions");
const { buyOnline } = await import("./purchase-actions");
const { listAdminDigitalEnrollments } = await import("../admin/online/queries");
const { renewalOffer } = await import("./renewal-account");
const { protect, revealText, sealText, supportCasePurpose } = await import("./vault");

const ACCESS_MS = digitalFreezeMs(42);
const KEY = demoProgram.sessions[0]?.key ?? "";
const PERIOD_ADDED = "/online/account?notice=period_added";
let phone = 10_000_000;

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(() => {
  jar.clear();
});

const row = (orderId: string) =>
  testDb().digitalEnrollment.findUniqueOrThrow({
    where: { orderId },
    include: { renewal: true, measurements: true, supportCases: true },
  });
const press = (token: string | undefined) => target(activate(form({ proof: token ?? "" })));

/** حساب مفتوح برابط بريده، بملف واستبيان مكتمل. */
async function provenAccount(profile: Record<string, unknown> = MAN) {
  const orderId = await paidMember();
  await store(orderId, profile);
  const { email } = await row(orderId);
  expect(await press((await issueClaim(email)) ?? "")).toBe("/online/today");
  return { orderId, email };
}

async function store(orderId: string, profile: Record<string, unknown>, completed = true) {
  await testDb().digitalEnrollment.update({
    where: { orderId },
    data: {
      profile: protect(profile, `profile:${orderId}`),
      surveyCompletedAt: completed ? new Date() : null,
    },
  });
}

/** يشتري من نموذج الشراء نفسه، ويرد الطلب الذي ختمه كوكي الشراء. */
async function buyFromForm(email: string, extra: Readonly<Record<string, string>> = {}) {
  const { slug, checkout, priceMinor } = openedProgram();
  phone += 1;
  const fields = form({
    slug,
    version: checkout.versionId,
    terms: checkout.termsVersion,
    idem: randomUUID(),
    amount: String(priceMinor),
    name: "مشترك",
    mobile: `05${String(phone)}`,
    adult: "yes",
    agreement: "yes",
    email,
    ...extra,
  });
  expect(await target(buyOnline(initialOnlineCheckout(null), fields))).toBe("/online/payment");
  const purchase = await readPurchase();
  if (!purchase) throw new Error("no purchase");
  return purchase;
}

describe("التجديد من الحساب", () => {
  it("النهاية معروضة قبل الدفع كما يكتبها الدفع، والدخول بعده إلى الحساب نفسه", async () => {
    const { orderId, email } = await provenAccount();
    const before = await row(orderId);
    const expected = new Date((before.expiresAt?.getTime() ?? 0) + ACCESS_MS);
    expect(await renewalOffer(42)).toEqual({ kind: "renews", email, endsAt: expected });

    const purchase = await buyFromForm(email.toUpperCase());
    expect(purchase.renews).toEqual({ endsAt: expected, linked: false });
    await payMember(purchase.orderId);
    expect((await row(orderId)).expiresAt).toEqual(expected);
    expect((await readPurchase())?.renews).toEqual({ endsAt: expected, linked: true });
    expect(await target(enterAfterPayment())).toBe("/online/account");
    expect((await currentEnrollment())?.orderId).toBe(orderId);
    expect((await row(orderId)).surveyCompletedAt).not.toBeNull();
  });

  it("كوكي شراء التجديد وحده لا يفتح الحساب، ورسالته تدخل إليه", async () => {
    const { orderId, email } = await provenAccount();
    const purchase = await buyFromForm(email);
    await payMember(purchase.orderId);
    jar.clear();
    await setPurchase(purchase.order.publicToken);
    expect(await target(enterAfterPayment())).toBe("/online/sign-in");
    expect(await issueSessionForOrder(purchase.orderId)).toBe(false);
    expect(await currentEnrollment()).toBeNull();
    const issued = await issueActivationClaim(purchase.orderId);
    expect(issued?.email).toBe(email);
    expect(await press(issued?.token)).toBe("/online/today");
    expect((await currentEnrollment())?.orderId).toBe(orderId);
  });

  it("بريد آخر في النموذج، أو جلسة لم تثبت بريدها، أو بلا جلسة: شراء مستقل", async () => {
    const account = await provenAccount();
    const gift = await buyFromForm(`gift-${account.email}`);
    expect((await row(gift.orderId)).renewal?.accountOrderId).toBeNull();
    expect(gift.renews).toBeNull();

    jar.clear();
    expect(await renewalOffer(42)).toBeNull();
    const typed = await buyFromForm(account.email);
    expect((await row(typed.orderId)).renewal?.accountOrderId).toBeNull();
    expect(typed.renews).toBeNull();

    const cookieOnly = await paidMember();
    await issueSessionForOrder(cookieOnly);
    expect(await renewalOffer(42)).toEqual({ kind: "prove" });
    const own = await buyFromForm((await row(cookieOnly)).email);
    expect((await row(own.orderId)).renewal?.accountOrderId).toBeNull();
  });

  it("مرحلة حمل أُعلنت في نموذج التجديد: الاستبيان يُعاد، وإعادة المرحلة نفسها لا تكرره", async () => {
    const { orderId, email } = await provenAccount(WOMAN);
    expect((await readPortal()).clearance).toBe("cleared");
    await buyFromForm(email, { gender: "female", stage: "standard" });
    expect((await row(orderId)).surveyCompletedAt).not.toBeNull();
    await buyFromForm(email, { gender: "female", stage: "pregnant" });
    const { profileRevision, surveyCompletedAt } = await row(orderId);
    expect(surveyCompletedAt).toBeNull();
    const { clearance, mealsOpen, meta } = await readPortal();
    expect([clearance, mealsOpen, meta.femaleStage]).toEqual(["incomplete", false, "pregnant"]);
    await buyFromForm(email, { gender: "female", stage: "pregnant" });
    expect((await row(orderId)).profileRevision).toBe(profileRevision);
  });
});

describe("برنامج المدة الجارية", () => {
  it("جلسات كل مدة على طلبها، والملف على الحساب، والحذف يشمل الطلبين", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T09:00:00Z") });
    try {
      const { orderId, email } = await provenAccount();
      const purchase = await buyFromForm(email);
      await payMember(purchase.orderId);
      await target(activityAction(form({ key: KEY })));
      vi.setSystemTime(new Date("2027-01-25T09:00:00Z"));
      expect(await press((await issueClaim(email)) ?? "")).toBe("/online/today");
      vi.setSystemTime(new Date("2027-02-20T09:00:00Z"));
      const second = await readPortal();
      expect(second.enrollment.programOrderId).toBe(purchase.orderId);
      expect([second.activity.length, second.clearance]).toEqual([0, "cleared"]);
      await target(activityAction(form({ key: KEY })));
      const started = await testDb().digitalActivity.findMany({
        where: { orderId: { in: [orderId, purchase.orderId] } },
      });
      expect(started.map((item) => item.orderId).sort()).toEqual(
        [orderId, purchase.orderId].sort(),
      );
      const members = await listAdminDigitalEnrollments(openedProgram().clubId);
      const shown = members.filter((member) =>
        [orderId, purchase.orderId].includes(member.orderId),
      );
      const totalSessions = 2 * demoProgram.sessions.length;
      expect(shown).toMatchObject([{ orderId, totalSessions, surveyCompleted: true }]);
      const { online } = await import("@/i18n/dictionaries/online-ar");
      await target(eraseProfile(form({ confirm: online.deleteProfile })));
      const left = await testDb().digitalActivity.count({
        where: { orderId: { in: [orderId, purchase.orderId] } },
      });
      expect(left).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("شراء بلا جلسة ببريد مشترك", () => {
  /** شراء بالبريد نفسه استُعمل بجلسة كوكي وكُتب فيه ملف وقياس وتذكرة. */
  async function usedPurchase(email: string, profile: Record<string, unknown>) {
    const { orderId } = await pendingMember(email);
    await payMember(orderId);
    await store(orderId, profile);
    for (const [recordedOn, kg] of [
      ["2026-12-01", 90],
      ["2026-12-02", 91],
    ] as const) {
      const sealedValue = protect(kg, `weight:${orderId}:${recordedOn}`);
      await testDb().digitalMeasure.create({ data: { orderId, recordedOn, sealedValue } });
    }
    const question = sealText("سؤال", supportCasePurpose(orderId));
    await testDb().digitalSupportCase.create({ data: { orderId, question } });
    return orderId;
  }

  it("رابط الشراء يضمه إلى الحساب: الأشد يغلب، والاستبيان يُعاد، والبيانات تنتقل مقروءة", async () => {
    const { orderId, email } = await provenAccount();
    await testDb().digitalMeasure.create({
      data: {
        orderId,
        recordedOn: "2026-12-01",
        sealedValue: protect(80, `weight:${orderId}:2026-12-01`),
      },
    });
    const added = await usedPurchase(email, { ...MAN, safety: "نعم", allergy: "نعم" });
    const token = (await issueActivationClaim(added))?.token;
    jar.clear();
    expect(await press(token)).toBe(PERIOD_ADDED);
    const portal = await readPortal();
    expect(portal.enrollment.orderId).toBe(orderId);
    expect([portal.clearance, portal.mealsOpen]).toEqual(["incomplete", false]);
    expect(portal.answers).toMatchObject({ safety: "نعم", allergy: "نعم" });
    expect(await readMeasurements(orderId)).toEqual([
      { day: "2026-12-01", kg: 80 },
      { day: "2026-12-02", kg: 91 },
    ]);
    const [supportCase] = (await row(orderId)).supportCases;
    expect(revealText(supportCase?.question ?? "", supportCasePurpose(orderId))).toBe("سؤال");
    expect((await row(added)).profile).toBeNull();
  });

  it("شراء هيأه النموذج وحده لا يعيد الاستبيان ولا يغيّر الملف", async () => {
    const { orderId, email } = await provenAccount();
    const { orderId: added } = await pendingMember(email);
    await payMember(added);
    await store(added, { gender: "female", femaleStage: "standard" }, false);
    expect(await press((await issueActivationClaim(added))?.token)).toBe(PERIOD_ADDED);
    const { clearance, meta } = await readPortal();
    expect([clearance, meta.gender]).toEqual(["cleared", "male"]);
    expect((await currentEnrollment())?.orderId).toBe(orderId);
  });

  it("ملف شراء لا يُقرأ يغلق البوابة ولا يُمحى", async () => {
    const { email } = await provenAccount();
    const { orderId: added } = await pendingMember(email);
    await payMember(added);
    await testDb().digitalEnrollment.update({
      where: { orderId: added },
      data: { profile: "unreadable" },
    });
    expect(await press((await issueActivationClaim(added))?.token)).toBe(PERIOD_ADDED);
    expect((await readPortal()).clearance).toBe("incomplete");
    expect((await row(added)).profile).toBe("unreadable");
  });

  it("دخول صاحب البريد إلى حسابه لا يأخذ شراء غيره: يراه، ويضيفه بضغطته", async () => {
    const { orderId, email } = await provenAccount();
    const { orderId: typed } = await pendingMember(email);
    await payMember(typed);
    expect(await press((await issueClaim(email)) ?? "")).toBe("/online/today");
    const member = await currentEnrollment();
    if (!member) throw new Error("fixture");
    expect((await row(typed)).renewal?.linkedAt).toBeNull();
    expect(await otherEnrollments(member)).toMatchObject([{ orderId: typed, addable: true }]);
    expect(await target(openOtherEnrollment(form({ order: typed })))).toBe(PERIOD_ADDED);
    expect((await row(typed)).renewal?.accountOrderId).toBe(orderId);
    expect(await target(openOtherEnrollment(form({ order: typed })))).toBe(PERIOD_ADDED);
  });
});
