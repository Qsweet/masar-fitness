import { createPromotion, TEST_DIGITAL_ACCESS_DAYS } from "@masar/db/test-support";
import { describe, expect, it } from "vitest";
import { online } from "@/i18n/dictionaries/online-ar";
import { MAN } from "@/test/health-screening-fixtures";
import {
  form,
  jar,
  openedProgram,
  payMember,
  pendingMember,
  target,
  testDb,
} from "@/test/online-member-harness";
import {
  actions,
  answer,
  HOME,
  newEmail,
  DAY_MS,
  mailsTo,
  started,
  trained,
  trialOf,
  prepareTrials,
} from "@/test/trial-harness";

/** التجربة المجانية (القرار 184): حذف بياناتها، وانتقالها إلى الاشتراك، ورسالتاها. */
const { currentTrial } = await import("./session");
const { runTrialDispatch } = await import("./mail");
const { enterProgram, currentEnrollment } = await import("../auth");
const { seedCheckoutProfile } = await import("../checkout-profile");
const { issueClaim } = await import("../claims");
const { openLink } = await import("../email-entry");
const { readMemberProfile } = await import("../profile-reader");
const { eraseProfile } = await import("../portal-actions");

prepareTrials();

describe("حذف البيانات", () => {
  it("يمسح الملف والتمارين ويوقف الرسائل، ولا يفتح تجربة ثانية", async () => {
    const { id, email } = await started(undefined, { offers: "yes" });
    await trained(id);
    expect(await target(actions.eraseTrial(form({})))).toBe(HOME);
    expect((await trialOf(email)).profile).not.toBeNull();
    await target(actions.eraseTrial(form({ confirm: online.deleteProfile })));
    const erased = await trialOf(email);
    expect(erased).toMatchObject({
      id,
      profile: null,
      surveyCompletedAt: null,
      offersConsentedAt: null,
      firstCompletedAt: null,
      activity: [],
      sets: [],
    });
    expect(erased.mails.map(({ state }) => state)).toEqual(["skipped", "skipped"]);
    expect(await testDb().digitalTrialLink.count({ where: { email } })).toBe(0);
    const again = await started(email);
    expect(again).toMatchObject({ id, expiresAt: erased.expiresAt });
    await runTrialDispatch();
    expect(mailsTo(email).filter(({ template }) => !template.endsWith("_link"))).toEqual([]);
  });
});

describe("الشراء", () => {
  it("من متصفح التجربة: مدة كاملة من الدفع، وتنتقل بياناتها ويُسأل عن السلامة من جديد", async () => {
    const { id, email } = await started();
    await trained(id);
    const cookies = new Map(jar);
    const { orderId } = await pendingMember(email);
    await payMember(orderId);
    for (const [name, value] of cookies) jar.set(name, value);
    expect(await enterProgram(orderId)).toBe("/online/today");
    const member = await testDb().digitalEnrollment.findUniqueOrThrow({
      where: { orderId },
      include: { activity: true, workoutSets: true },
    });
    const { grantedAt, expiresAt } = member;
    expect((expiresAt?.getTime() ?? 0) - (grantedAt?.getTime() ?? 0)).toBe(
      TEST_DIGITAL_ACCESS_DAYS * DAY_MS,
    );
    expect(member.surveyCompletedAt).toBeNull();
    const { answers } = readMemberProfile(orderId, member.profile);
    expect(answers.goal).toBe(MAN.goal);
    expect(answers.safety).toBeUndefined();
    expect(member.activity.map(({ activityKey }) => activityKey)).toEqual(["foundations"]);
    expect(member.workoutSets).toMatchObject([{ reps: 10, weightTenths: 125, rpe: 7 }]);
    expect((await currentEnrollment())?.sessionByEmail).toBe(true);
    const merged = await trialOf(email);
    expect(merged).toMatchObject({ profile: null, activity: [], sets: [] });
    expect(merged.mergedAt).not.toBeNull();
    expect(await currentTrial()).toBeNull();
  });

  it("نموذج الشراء زرع ملفه: تنتقل إجابات التجربة، ويبقى ما اختاره عند الشراء، والأشد يغلب", async () => {
    const { id, email } = await started();
    await answer(id, { ...MAN, allergy: "نعم" });
    const cookies = new Map(jar);
    const { orderId } = await pendingMember(email);
    await seedCheckoutProfile(
      orderId,
      form({ gender: "female", stage: "pregnant", age: "46_plus", weight: "71" }),
    );
    await payMember(orderId);
    for (const [name, value] of cookies) jar.set(name, value);
    expect(await enterProgram(orderId)).toBe("/online/today");
    const { profile, surveyCompletedAt } = await testDb().digitalEnrollment.findUniqueOrThrow({
      where: { orderId },
    });
    const { answers, meta } = readMemberProfile(orderId, profile);
    const { goal, routine, foods, days } = MAN;
    expect(answers).toMatchObject({ goal, routine, foods, days, allergy: "نعم" });
    expect([answers.safety, surveyCompletedAt]).toEqual([undefined, null]);
    expect(meta).toMatchObject({
      gender: "female",
      femaleStage: "pregnant",
      ageBracket: "46_plus",
      initialWeightKg: 71,
    });
  });

  it("ضغطة ثانية على الدخول بعد الشراء: الجلسة قائمة، فلا صفحة دخول", async () => {
    const { email } = await started();
    const cookies = new Map(jar);
    const { orderId } = await pendingMember(email);
    await payMember(orderId);
    for (const [name, value] of cookies) jar.set(name, value);
    expect(await enterProgram(orderId)).toBe("/online/today");
    expect(await enterProgram(orderId)).toBe("/online/today");
    expect((await currentEnrollment())?.sessionByEmail).toBe(true);
    // وكوكي الشراء وحده، بلا جلسة، لا يفتح ما فُتح بالبريد
    jar.clear();
    expect(await enterProgram(orderId)).toBe("/online/sign-in");
  });

  it("من متصفح آخر: لا ينتقل شيء بكوكي الشراء، وينتقل برابط البريد", async () => {
    const { id, email } = await started();
    await trained(id);
    const { orderId } = await pendingMember(email);
    await payMember(orderId);
    expect(await enterProgram(orderId)).toBe("/online/today");
    expect((await trialOf(email)).mergedAt).toBeNull();
    expect((await currentEnrollment())?.sessionByEmail).toBe(false);
    expect(await openLink((await issueClaim(email)) ?? "")).toBe(0);
    expect((await trialOf(email)).mergedAt).not.toBeNull();
    expect(await testDb().digitalActivity.count({ where: { orderId } })).toBe(1);
  });

  it("تجربة ببريد غير بريد الشراء لا تثبت بريده", async () => {
    const { id } = await started();
    await trained(id);
    const cookies = new Map(jar);
    const { orderId } = await pendingMember(newEmail());
    await payMember(orderId);
    for (const [name, value] of cookies) jar.set(name, value);
    await enterProgram(orderId);
    expect((await currentEnrollment())?.sessionByEmail).toBe(false);
    expect(await testDb().digitalActivity.count({ where: { orderId } })).toBe(0);
  });

  it("حذف ملف المشترك يمسح تجربة بريده معه", async () => {
    const { id, email } = await started();
    await trained(id);
    const { orderId } = await pendingMember(email);
    await payMember(orderId);
    jar.clear();
    await openLink((await issueClaim(email)) ?? "");
    // ملف لم يُقرأ وقت النقل يبقى على صف التجربة
    await testDb().digitalTrial.update({ where: { id }, data: { profile: "unreadable" } });
    await target(eraseProfile(form({ confirm: online.deleteProfile })));
    expect((await trialOf(email)).profile).toBeNull();
  });
});

describe("رسالتا التجربة", () => {
  const queued = (email: string) =>
    mailsTo(email).filter(({ template }) => !template.endsWith("_link"));
  /** يقدّم موعد رسالة النهاية إلى الآن. */
  const ripen = (trialId: string) =>
    testDb().digitalTrialMail.updateMany({
      where: { trialId, kind: "ending" },
      data: { dueAt: new Date(), nextAttemptAt: new Date() },
    });

  it("الترحيب أولًا ثم النهاية، مرة لكل منهما، بلا رمز دخول ولا عرض لمن لم يوافق", async () => {
    const { id, email } = await started();
    await runTrialDispatch();
    expect(queued(email).map(({ template }) => template)).toEqual(["masar_online_trial_welcome"]);
    await ripen(id);
    await runTrialDispatch();
    await runTrialDispatch();
    const [welcome, ending] = queued(email);
    expect(queued(email)).toHaveLength(2);
    expect(`${welcome?.html ?? ""}${ending?.html ?? ""}`).not.toMatch(/#[\w-]{43}/u);
    expect(ending?.html).not.toContain("#subscribe");
  });

  it("من وافق: رابط الباقات، بلا سعر حين لا عرض أنشأه النادي", async () => {
    const { id, email } = await started(undefined, { offers: "yes" });
    await ripen(id);
    await runTrialDispatch();
    const ending = queued(email).at(-1)?.html;
    expect(ending).toContain("/online#subscribe");
    expect(ending).not.toContain("ريال");
  });

  it("من وافق، وللنادي عرض تلقائي سارٍ: سعره في الرسالة. ومن لم يوافق لا يصله", async () => {
    const promotionId = await createPromotion(testDb(), openedProgram().clubId, {
      percentBps: 2_000,
    });
    const agreed = await started(undefined, { offers: "yes" });
    const silent = await started();
    await ripen(agreed.id);
    await ripen(silent.id);
    await runTrialDispatch();
    await testDb().promotion.update({ where: { id: promotionId }, data: { status: "paused" } });
    const { nameAr } = await testDb().product.findFirstOrThrow({
      where: { slug: openedProgram().slug },
    });
    const html = queued(agreed.email).at(-1)?.html;
    expect(html).toContain(`«${nameAr}»: 399.20 ريال بدل 499 ريال`);
    expect(queued(silent.email).at(-1)?.html).not.toMatch(/ريال|#subscribe/u);
  });

  it("أوقف ذكر العروض، أو اشترى: لا يصله ما لم يعد له", async () => {
    const stopped = await started(undefined, { offers: "yes" });
    await target(actions.stopTrialOffers());
    await ripen(stopped.id);
    const buyer = await started();
    await ripen(buyer.id);
    const { orderId } = await pendingMember(buyer.email);
    await payMember(orderId);
    await runTrialDispatch();
    expect(queued(stopped.email).at(-1)?.html).not.toContain("#subscribe");
    expect(queued(buyer.email)).toEqual([]);
    expect((await trialOf(buyer.email)).mails.map(({ lastReason }) => lastReason)).toEqual([
      "converted",
      "converted",
    ]);
  });
});
