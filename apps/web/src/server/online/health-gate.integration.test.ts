import type { ComponentProps } from "react";
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import type * as CoachPanel from "@/features/online/shopping-and-coach";
import { nutritionText } from "@/i18n/dictionaries/nutrition-ar";
import { healthGateText } from "@/i18n/dictionaries/health-screening-ar";
import { BLOCKED, bodyScan, formScan, MAN, pulse, WOMAN } from "@/test/health-screening-fixtures";
import {
  closeProgram,
  form,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** بوابة السلامة البدنية على كل مدخل خادمي للتمرين، بقاعدة وتشفير حقيقيين (EA-004، EA-005، القرار 142). */
type PanelProps = ComponentProps<typeof CoachPanel.ShoppingAndCoachPanel>;
const SESSION = demoProgram.sessions[0];
const KEY = SESSION?.key ?? "";
let orderId = "";
let panel: PanelProps | undefined;

mockRuntime();
vi.doMock("@/features/online/shopping-and-coach", async (load) => {
  const actual = await load<typeof CoachPanel>();
  return {
    ShoppingAndCoachPanel: (props: PanelProps) => {
      panel = props;
      return createElement(actual.ShoppingAndCoachPanel, props);
    },
  };
});

const { issueSessionForOrder } = await import("./auth");
const { readAccountPortal, readPortal } = await import("./portal");
const portalActions = await import("./portal-actions");
const twinActions = await import("./twin-actions");
const { saveBodyScanAction, saveFormScanAction } = await import("./scan-actions");
const { saveRppgScanAction, syncShoppingCheckedAction } = await import("./after-sales-actions");
const { submitCoachQuestionAction } = await import("./engagement-actions");
const { protect } = await import("./vault");
const { default: OnlinePage } = await import("@/app/[locale]/online/[[...screen]]/page");

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(async () => {
  panel = undefined;
  orderId = await paidMember();
  await issueSessionForOrder(orderId);
  await target(portalActions.recordWeight(form({ weight: "80", consent: "yes" })));
});

/** الملف كما كتبه الإصدار السابق أو الحالي، مع وقت تأكيد الاستبيان أو بلاه. */
async function store(profile: Record<string, unknown> | null, completed = true) {
  await testDb().digitalEnrollment.update({
    where: { orderId },
    data: {
      ...(profile === null ? {} : { profile: protect(profile, `profile:${orderId}`) }),
      surveyCompletedAt: completed ? new Date() : null,
      profileRevision: { increment: 1 },
    },
  });
}

const set = { activityKey: KEY, blockIndex: 0, setNumber: 1, reps: 10, weightKg: 5, rpe: 7 };
const setFields = { activityKey: KEY, blockIndex: "0", setNumber: "2", reps: "10", weightKg: "5" };
const readiness = { sleepHours: "7", soreness: "2", energy: "4" };

/** كل إجراء خادمي يصف تمرينًا أو يسجّله أو يحفظ مسحًا أو قائمة وجبات: هل نفّذ؟ */
const ACTIONS: Readonly<Record<string, () => Promise<boolean>>> = {
  "بدء الجلسة": async () =>
    (await target(portalActions.activityAction(form({ key: KEY, mode: "start" })))) ===
    "/online/workout",
  "جولة فورية": async () => (await twinActions.logWorkoutSetInstantAction(set)).ok,
  "جولة بالنموذج": async () =>
    (await target(twinActions.logWorkoutSetAction(form({ ...setFields, rpe: "7" })))) ===
    "/online/workout?notice=saved",
  "الجاهزية الصباحية": async () =>
    (await target(twinActions.recordReadinessAction(form(readiness)))) ===
    "/online/today?notice=saved",
  "مسح القوام": async () => (await saveBodyScanAction(bodyScan)).saved,
  "تحليل التمرين": async () => (await saveFormScanAction(formScan)).saved,
  "قياس النبض": async () => (await saveRppgScanAction(pulse)).saved,
  "قائمة المقاضي": async () => (await syncShoppingCheckedAction(["بيض"])).saved,
  "إنهاء الجلسة": async () =>
    (await target(portalActions.activityAction(form({ key: KEY, mode: "finish" })))) ===
    "/online/today?notice=saved",
};

async function runAll(): Promise<Record<string, boolean>> {
  const done: Record<string, boolean> = {};
  for (const [name, run] of Object.entries(ACTIONS)) done[name] = await run();
  return done;
}

function every(value: boolean): Record<string, boolean> {
  return Object.fromEntries(Object.keys(ACTIONS).map((name) => [name, value]));
}

async function trainingRows(): Promise<number> {
  const where = { orderId };
  const counts = await Promise.all([
    testDb().digitalActivity.count({ where }),
    testDb().digitalWorkoutSet.count({ where }),
    testDb().digitalReadiness.count({ where }),
  ]);
  return counts.reduce((sum, count) => sum + count, 0);
}

async function screenHtml(screen: string): Promise<string> {
  const page = await OnlinePage({
    params: Promise.resolve({ locale: "ar", screen: [screen] }),
    searchParams: Promise.resolve({}),
  });
  const { prelude } = await prerender(page);
  return new Response(prelude).text();
}

const ROADMAP = "خريطة جلسات البرنامج";

describe("من لم يجتز فحص السلامة", () => {
  it.each(BLOCKED)("%s: كل المداخل مغلقة ولا صف يُكتب", async (_name, profile, done, text) => {
    await store(profile, done);
    expect(await runAll()).toEqual(every(false));
    expect(await trainingRows()).toBe(0);
    const { meta } = await readPortal();
    const written = [meta.bodyScanLatest, meta.lastFormScan, meta.lastRppgScan];
    expect([...written, meta.shoppingChecked].every((value) => value === undefined)).toBe(true);
    for (const screen of ["today", "workout", "scan", "plan", "week"]) {
      const html = await screenHtml(screen);
      expect(html, screen).toContain(text);
      for (const hidden of [SESSION?.blocks[0]?.title, "kcal", nutritionText.title, ROADMAP])
        expect(html, screen).not.toContain(hidden);
    }
    // ما يصل إلى مكوّن العميل: لا مقاضي، والمساعد يعرف أن البوابة مغلقة (EA-024)
    expect(panel).toMatchObject({
      shoppingItems: [],
      showShopping: false,
      concierge: { trainingCleared: false, foodCleared: false },
    });
  });

  it("الحساب وسؤال المدرب والقياس تبقى متاحة", async () => {
    await store({ ...MAN, safety: "نعم" });
    expect((await readAccountPortal()).enrollment.orderId).toBe(orderId);
    const question = submitCoachQuestionAction(form({ question: "متى أستطيع البدء؟" }));
    expect(await target(question)).toBe("/online/plan?notice=saved");
    const weight = portalActions.recordWeight(form({ weight: "80", consent: "yes" }));
    expect(await target(weight)).toBe("/online/week?notice=saved");
    expect(await screenHtml("plan")).toContain('id="coach-desk"');
  });
});

describe("من اجتاز فحص السلامة", () => {
  it.each([
    ["رجل", MAN],
    ["امرأة", WOMAN],
  ])("%s: كل المداخل تعمل", async (_name, profile) => {
    await store(profile);
    expect(await screenHtml("workout")).toContain(SESSION?.blocks[0]?.title);
    expect(await screenHtml("plan")).toContain("kcal");
    expect(panel?.concierge).toMatchObject({ trainingCleared: true, foodCleared: true });
    expect(panel?.shoppingItems.length).toBeGreaterThan(0);
    expect(await screenHtml("scan")).toContain("تقييم القوام 3D");
    expect(await screenHtml("week")).toContain(ROADMAP);
    expect(await screenHtml("today")).not.toContain(healthGateText.title);
    expect(await runAll()).toEqual(every(true));
    expect(await trainingRows()).toBe(3 + 1);
  });

  it("الحساسية تغلق اقتراح الطعام وحده", async () => {
    await store({ ...MAN, allergy: "نعم" });
    await screenHtml("plan");
    expect(panel?.concierge).toMatchObject({ trainingCleared: true, foodCleared: false });
  });
});
