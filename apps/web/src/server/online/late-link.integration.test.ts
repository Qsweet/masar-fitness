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
  openProgram,
  paidMember,
  payMember,
  pendingMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** ضم شراء كُتب بلا جلسة بعد إثبات البريد، وما يُعرض من بياناته (القرار 180، الدفعة 2). */
mockRuntime();
vi.doMock("../checkout/throttle", () => ({ requestIp: () => Promise.resolve("203.0.113.1") }));
vi.doMock("./throttle", () => ({ allowSignInClaim: () => Promise.resolve("allowed") }));

const { currentEnrollment, issueSessionForOrder, readPurchase, setPurchase } =
  await import("./auth");
const { activate, openOtherEnrollment } = await import("./auth-actions");
const { seedCheckoutProfile } = await import("./checkout-profile");
const { issueActivationClaim, issueClaim } = await import("./claims");
const { otherEnrollments } = await import("./email-proof");
const { readMeasurements, readPortal } = await import("./portal");
const { applyAnswers, eraseProfile } = await import("./portal-actions");
const { digestToken, protect, revealText, sealText, supportCasePurpose } = await import("./vault");

const ACCESS_MS = digitalFreezeMs(42);
const KEY = demoProgram.sessions[0]?.key ?? "";
const PERIOD_ADDED = "/online/account?notice=period_added";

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

  it("جمع اشتراكين فتحهما صاحب البريد: الأشد يغلب، والاستبيان يُعاد، والبيانات تنتقل مقروءة", async () => {
    const { orderId, email } = await provenAccount();
    await testDb().digitalMeasure.create({
      data: {
        orderId,
        recordedOn: "2026-12-01",
        sealedValue: protect(80, `weight:${orderId}:2026-12-01`),
      },
    });
    const added = await usedPurchase(email, { ...MAN, safety: "نعم", allergy: "نعم" });
    await prove(added);
    await press((await issueActivationClaim(orderId))?.token);
    expect(await target(openOtherEnrollment(form({ order: added })))).toBe(PERIOD_ADDED);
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

  /** دليل فتح بالبريد، كما يكتبه الرابط على اشتراك. */
  const prove = (orderId: string) =>
    testDb().digitalAuthProof.create({
      data: {
        orderId,
        digest: digestToken(randomUUID()),
        purpose: "claim",
        expiresAt: new Date(),
        consumedAt: new Date(),
      },
    });

  it("حساب لم يُجب بعد وملفه من نموذج الشراء: إجابات الاشتراك المضاف تنتقل، والسلامة والحمل يُسألان", async () => {
    const { orderId, email } = await pendingMember();
    await seedCheckoutProfile(orderId, form({ gender: "female", age: "46_plus" }));
    await payMember(orderId);
    await prove(orderId);
    const added = await usedPurchase(email, { ...WOMAN, allergy: "نعم" });
    await prove(added);
    await press((await issueActivationClaim(orderId))?.token);
    expect(await target(openOtherEnrollment(form({ order: added })))).toBe(PERIOD_ADDED);
    const { answers, meta, clearance } = await readPortal();
    expect(answers).toMatchObject({ goal: WOMAN.goal, foods: WOMAN.foods, allergy: "نعم" });
    expect([answers.safety, answers.pregnancy, clearance]).toEqual([
      undefined,
      undefined,
      "incomplete",
    ]);
    expect(meta.ageBracket).toBe("46_plus");
  });

  it("رابط شراء استُعمل بكوكي قبله: تُضاف مدته، ولا يُعرض ما كُتب فيه، ويُعاد الاستبيان", async () => {
    const { orderId, email } = await provenAccount();
    const added = await usedPurchase(email, { ...MAN, safety: "نعم", allergy: "نعم" });
    await testDb().digitalActivity.create({ data: { orderId: added, activityKey: KEY } });
    const token = (await issueActivationClaim(added))?.token;
    jar.clear();
    expect(await press(token)).toBe(PERIOD_ADDED);
    const portal = await readPortal();
    expect(portal.enrollment.orderId).toBe(orderId);
    expect([portal.clearance, portal.answers.safety]).toEqual(["incomplete", undefined]);
    expect(await readMeasurements(orderId)).toEqual([]);
    expect((await row(orderId)).supportCases).toEqual([]);
    expect(await testDb().digitalActivity.count({ where: { orderId: added } })).toBe(0);
    const { online } = await import("@/i18n/dictionaries/online-ar");
    await target(eraseProfile(form({ confirm: online.deleteProfile })));
    expect(await row(added)).toMatchObject({ profile: null, measurements: [], supportCases: [] });
  });

  it("الأقدم كتبه غير صاحب البريد: الجديد يُفتح وحده، ولا يقرأ أحد صحة الآخر، والجمع باختيار صريح", async () => {
    const stranger = new Map<string, string>();
    const older = await usedPurchase(`mix-${randomUUID()}@example.test`, { ...MAN, safety: "نعم" });
    const { email } = await row(older);
    await testDb().digitalActivity.create({ data: { orderId: older, activityKey: KEY } });
    await issueSessionForOrder(older);
    for (const [name, value] of jar) stranger.set(name, value);

    jar.clear();
    const { orderId: own } = await pendingMember(email);
    await payMember(own);
    expect(await press((await issueActivationClaim(own))?.token)).toBe("/online/today");
    const member = await currentEnrollment();
    if (!member) throw new Error("fixture");
    expect([member.orderId, member.accountOrderIds]).toEqual([own, [own]]);
    expect((await readPortal()).answers).toEqual({});
    expect(await otherEnrollments(member)).toMatchObject([{ orderId: older, addable: true }]);
    const owner = new Map(jar);

    // من كتب البريد خطأً يبقى في اشتراكه وبياناته
    jar.clear();
    for (const [name, value] of stranger) jar.set(name, value);
    expect((await readPortal()).answers.safety).toBe("نعم");

    jar.clear();
    for (const [name, value] of owner) jar.set(name, value);
    await store(own, MAN);
    const ends = await Promise.all([row(own), row(older)]);
    expect(await target(openOtherEnrollment(form({ order: older })))).toBe(PERIOD_ADDED);
    const portal = await readPortal();
    expect(portal.enrollment.orderId).toBe(own);
    expect([portal.clearance, portal.answers.safety]).toEqual(["incomplete", undefined]);
    expect([portal.activity, await readMeasurements(own)]).toEqual([[], []]);
    const joined = await row(own);
    const begun = ends[1].grantedAt?.getTime() ?? 0;
    expect(joined.expiresAt).toEqual(new Date(begun + 2 * ACCESS_MS));

    jar.clear();
    for (const [name, value] of stranger) jar.set(name, value);
    expect(await currentEnrollment()).toBeNull();
  });

  it("كوكي شراء رُبط بعد دفعه لا يعرض نهاية حساب صاحب البريد", async () => {
    const { email } = await provenAccount();
    const { orderId: typed, publicToken } = await pendingMember(email);
    await payMember(typed);
    await press((await issueClaim(email)) ?? "");
    expect(await target(openOtherEnrollment(form({ order: typed })))).toBe(PERIOD_ADDED);
    jar.clear();
    await setPurchase(publicToken);
    const seen = await readPurchase();
    expect(seen?.renews).toBeNull();
    expect(seen?.access.expiresAt).toEqual((await row(typed)).expiresAt);
  });

  it.each([
    ["حمل كُتب في نموذج الشراء", { gender: "female", femaleStage: "pregnant" }, false],
    ["إصابة كُتبت في استبيانه", { ...WOMAN, safety: "نعم" }, true],
  ])("%s: اعتماد الإجابات القديمة وحده لا يفتح التمرين بعد الجمع", async (_name, typed, done) => {
    const { orderId, email } = await provenAccount(WOMAN);
    expect((await readPortal()).clearance).toBe("cleared");
    const { orderId: added } = await pendingMember(email);
    await payMember(added);
    await store(added, typed, done);
    expect(await press((await issueActivationClaim(added))?.token)).toBe(PERIOD_ADDED);
    const { answers, meta } = await readPortal();
    expect([answers.safety, answers.pregnancy]).toEqual([undefined, undefined]);
    // حال الشراء المضاف لا تُعرض، وبقية إجابات الحساب باقية
    expect([meta.femaleStage, answers.goal]).toEqual(["standard", WOMAN.goal]);
    const revision = String((await row(orderId)).profileRevision);
    expect(await target(applyAnswers(form({ revision })))).toBe("/online/survey");
    expect((await readPortal()).clearance).toBe("incomplete");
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
