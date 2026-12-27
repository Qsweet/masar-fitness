import { describe, expect, it, vi } from "vitest";
import { online } from "@/i18n/dictionaries/online-ar";
import { MAN, WOMAN } from "@/test/health-screening-fixtures";
import { form, jar, payMember, pendingMember, target, testDb } from "@/test/online-member-harness";
import {
  actions,
  activity,
  answer,
  DAY_MS,
  DAYS,
  HOME,
  mailsTo,
  newEmail,
  open,
  portal,
  publish,
  request,
  sent,
  type SentMail,
  shift,
  started,
  tokenIn,
  trained,
  trialOf,
  prepareTrials,
} from "@/test/trial-harness";

/** التجربة المجانية (القرار 184): الإعداد، وطلب الرابط وفتحه، وما يُفتح ومتى يُغلق. */
const { currentTrial, requireOpenTrial } = await import("./session");
const { shownTrialTerms } = await import("./settings");
const { trialTerms } = await import("./terms");
const { runTrialDispatch } = await import("./mail");

prepareTrials();

describe("الإعداد", () => {
  it("مطفأة: كل إجراء 404 ولا رسالة، ولو كانت تجربة قائمة", async () => {
    await started();
    sent.length = 0;
    await publish({ enabled: false, days: String(DAYS), meals: true });
    expect([await trialTerms(), await shownTrialTerms()]).toEqual([null, null]);
    const data = form({ email: newEmail(), adult: "yes", key: "foundations" });
    const all = [
      actions.requestTrial,
      actions.openTrial,
      actions.saveTrialSurvey,
      actions.applyTrialAnswers,
      actions.trialActivity,
      actions.eraseTrial,
      actions.stopTrialOffers,
      actions.leaveTrial,
    ];
    for (const action of all) await expect(action(data)).rejects.toThrow("not found");
    await runTrialDispatch();
    expect(sent).toEqual([]);
  });

  it("البريد غير مضبوط: لا يقول إنه أرسل، ولا رابط يُكتب", async () => {
    vi.stubEnv("ONLINE_MAIL_URL", "");
    const email = newEmail();
    expect(await request(email)).toBe(HOME);
    expect(await testDb().digitalTrialLink.count({ where: { email } })).toBe(0);
  });
});

describe("طلب الرابط", () => {
  it("الرد والرسالة سواء لبريد جديد ومجرِّب ومشترك", async () => {
    const [fresh, tried] = [newEmail(), newEmail()];
    await started(tried);
    const member = await pendingMember(newEmail());
    await payMember(member.orderId);
    sent.length = 0;
    const strip = (mail: SentMail | undefined) => [
      mail?.template,
      mail?.subject,
      mail?.html.replace(tokenIn(mail), ""),
    ];
    for (const email of [fresh, tried, member.email]) {
      jar.clear();
      expect(await request(email)).toBe(`${HOME}?notice=sent`);
      expect(jar.size).toBe(0);
      expect(strip(mailsTo(email)[0])).toEqual(strip(mailsTo(fresh)[0]));
    }
  });

  it("بلا إقرار العمر، وبريد لا يُقرأ: مرفوض بلا رسالة", async () => {
    expect(await target(actions.requestTrial(form({ email: newEmail() })))).toContain("invalid");
    expect(await request("ليس بريدًا")).toContain("invalid");
    expect(sent).toEqual([]);
  });

  it("موافقة العروض ممن وصله الرابط وحده: ما يُرسل مع الطلب لا يُحفظ", async () => {
    const email = newEmail();
    await request(email, { offers: "yes" });
    expect(await open(tokenIn(mailsTo(email)[0]))).toBe(HOME);
    expect((await trialOf(email)).offersConsentedAt).toBeNull();
    const agreed = await started(undefined, { offers: "yes" });
    expect(agreed.offersConsentedAt).not.toBeNull();
  });
});

describe("فتح الرابط", () => {
  it("لا تجربة قبل فتحه، وتبدأ المدة عنده، بلا طلب ولا اشتراك", async () => {
    const orders = await testDb().order.count();
    const email = ` ${newEmail().toUpperCase()} `;
    const normal = email.trim().toLowerCase();
    await request(email);
    expect(await testDb().digitalTrial.count({ where: { email: normal } })).toBe(0);
    expect(await open(tokenIn(mailsTo(normal)[0]))).toBe(HOME);
    const trial = await trialOf(normal);
    expect(trial.expiresAt.getTime() - trial.startedAt.getTime()).toBe(DAYS * DAY_MS);
    expect(await testDb().order.count()).toBe(orders);
    expect(await testDb().digitalEnrollment.count({ where: { email: normal } })).toBe(0);
  });

  it("رابطان لبريد واحد: الأقدم يبطل، والعودة بالمدة نفسها، والرابط لا يعمل مرتين", async () => {
    const email = newEmail();
    const first = await started(email);
    const used = tokenIn(mailsTo(email)[0]);
    expect(await open(used)).toBe(HOME); // نقرة ثانية في المتصفح نفسه
    jar.clear();
    expect(await open(used)).toBe(`${HOME}?notice=expired`);
    await request(email);
    await request(email);
    const [, second, third] = mailsTo(email).map(tokenIn);
    expect(await open(second ?? "")).toBe(`${HOME}?notice=expired`);
    expect(await open(third ?? "")).toBe(HOME);
    const again = await trialOf(email);
    expect([again.id, again.expiresAt]).toEqual([first.id, first.expiresAt]);
    expect(again.mails).toHaveLength(2);
  });

  it("نقرتان متزامنتان: تجربة واحدة", async () => {
    const email = newEmail();
    await request(email);
    const token = tokenIn(mailsTo(email)[0]);
    await Promise.all([open(token), open(token), open(token)]);
    expect(await testDb().digitalTrial.count({ where: { email } })).toBe(1);
  });

  it("من له اشتراك سابق انتهى واستُرد: لا تجربة، ويُقال له بعد فتح رابطه", async () => {
    const { orderId, email } = await pendingMember(newEmail());
    await payMember(orderId);
    await testDb().$transaction([
      testDb().$executeRaw`SET LOCAL session_replication_role = replica`,
      testDb()
        .$executeRaw`UPDATE digital_enrollments SET granted_at = granted_at - interval '400 days',
        expires_at = expires_at - interval '400 days' WHERE order_id = ${orderId}::uuid`,
      testDb().$executeRaw`UPDATE orders SET status = 'refunded' WHERE id = ${orderId}::uuid`,
    ]);
    jar.clear();
    await request(email);
    expect(await open(tokenIn(mailsTo(email)[0]))).toBe(`${HOME}?notice=member`);
    expect(await testDb().digitalTrial.count({ where: { email } })).toBe(0);
    expect(await currentTrial()).toBeNull();
  });
});

describe("ما يُفتح", () => {
  it("لا تمرين ولا وجبة قبل السلامة، ولا لمن يحتاج مراجعة", async () => {
    const { id } = await started();
    expect(await portal()).toMatchObject({ clearance: "incomplete", meals: [] });
    expect(await activity("foundations")).toBe(HOME);
    await answer(id, { ...WOMAN, pregnancy: "pregnant", femaleStage: "pregnant" });
    expect(await portal()).toMatchObject({ clearance: "review", meals: [] });
    expect(await activity("foundations")).toBe(HOME);
    expect((await trialOf((await currentTrial())?.email ?? "")).activity).toEqual([]);
  });

  it("تمارين بعدد الأيام بترتيبها، وما بعدها مقفل ولا يُفتح بإرسال مباشر", async () => {
    const { id } = await started();
    await answer(id, MAN);
    const view = await portal();
    expect(view.sessions.map(({ key }) => key)).toEqual(["foundations", "balance"]);
    expect(view.locked.map(({ key }) => key)).toEqual(["mobility"]);
    expect(JSON.stringify(view.locked)).not.toContain("blocks");
    expect(view.meals.length).toBeGreaterThan(0);
    expect(view.meals.every((meal) => meal.alternatives.length === 0)).toBe(true);
    expect(await activity("balance")).toBe(HOME);
    for (const key of ["foundations", "balance"]) {
      expect(await activity(key)).toBe(`${HOME}/workout`);
      expect(await activity(key, "finish")).toBe(`${HOME}?notice=saved`);
    }
    expect(await activity("mobility")).toBe(HOME);
    expect((await portal()).active).toBeUndefined();
  });

  it("الوجبات مطفأة في الإعداد: لا وجبة", async () => {
    await publish({ enabled: true, days: String(DAYS), meals: false });
    await answer((await started()).id, MAN);
    expect((await portal()).meals).toEqual([]);
  });

  it("إنهاء تمرين لم يبدأ لا يُحسب تفاعلًا", async () => {
    const { id, email } = await started();
    await answer(id, MAN);
    await activity("foundations", "finish");
    expect(await trialOf(email)).toMatchObject({ firstCompletedAt: null, activity: [] });
  });

  it("انتهت المدة: كل ما تفتحه يُغلق، والحذف والرابط يعملان", async () => {
    const { id, email } = await started();
    await trained(id);
    await shift(id, DAYS * DAY_MS);
    await expect(requireOpenTrial()).rejects.toThrow(HOME);
    expect(await activity("balance")).toBe(HOME);
    expect(await target(actions.saveTrialSurvey(form({ stage: "finish" })))).toBe(HOME);
    jar.clear();
    await request(email);
    expect(await open(tokenIn(mailsTo(email).at(-1)))).toBe(HOME);
    expect((await currentTrial())?.id).toBe(id);
    expect(await target(actions.eraseTrial(form({ confirm: online.deleteProfile })))).toContain(
      "erased",
    );
  });
});
