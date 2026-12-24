import { createTestStaff, type TestStaff } from "@masar/db/test-support";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { nutritionText as t } from "@/i18n/dictionaries/nutrition-ar";
import { onlineTargetsAr } from "@/i18n/admin/online-targets-ar";
import { online } from "@/i18n/dictionaries/online-ar";
import { MAN, WOMAN } from "@/test/health-screening-fixtures";
import {
  closeProgram,
  form,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** أهداف التغذية من إجابات المشترك على كل شاشة، والتجاوز الصريح من الإدارة (EA-022، EA-023، القرار 145). */
let orderId = "";
let staff: TestStaff;

mockRuntime();
vi.doMock("@/server/admin/guard", () => ({
  requireStaff: () => Promise.resolve({ staff: { ...staff, role: "owner" } }),
}));

const { issueSessionForOrder } = await import("./auth");
const { readExtendedProfile } = await import("./profile-reader");
const portalActions = await import("./portal-actions");
const { protect } = await import("./vault");
const { updateDigitalOfferContentAction } = await import("@/server/admin/actions/online");
const { default: OnlinePage } = await import("@/app/[locale]/online/[[...screen]]/page");
const { default: AdminPrograms } = await import("@/app/admin/(panel)/online/programs/page");

beforeAll(async () => {
  await openProgram();
  // نادي البرنامج نفسه لا أول نادٍ: القاعدة قد تحوي ناديًا آخر
  const product = await testDb().product.findFirstOrThrow({
    where: { versions: { some: { digitalOffer: { isNot: null } } } },
    select: { clubId: true },
  });
  staff = await createTestStaff(testDb(), product.clubId, { role: "owner" });
});
afterAll(closeProgram);
beforeEach(async () => {
  await testDb().digitalOffer.updateMany({ data: { content: demoProgram } });
  orderId = await paidMember();
  await issueSessionForOrder(orderId);
});

async function store(profile: Record<string, unknown>) {
  await testDb().digitalEnrollment.update({
    where: { orderId },
    data: { profile: protect(profile, `profile:${orderId}`), surveyCompletedAt: new Date() },
  });
}

async function weigh(weight: string) {
  const saved = await target(portalActions.recordWeight(form({ weight, consent: "yes" })));
  expect(saved).toBe("/online/week?notice=saved");
}

async function html(page: Promise<React.ReactNode>): Promise<string> {
  const { prelude } = await prerender(await page);
  return (await new Response(prelude).text()).replaceAll("<!-- -->", "");
}

function screenHtml(screen: string): Promise<string> {
  return html(
    OnlinePage({
      params: Promise.resolve({ locale: "ar", screen: [screen] }),
      searchParams: Promise.resolve({}),
    }),
  );
}

async function meta() {
  const row = await testDb().digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
  return readExtendedProfile(orderId, row.profile);
}

describe("الأهداف من إجابات المشترك", () => {
  it("«اليوم»: وزن الشراء لا يُعرض كأنه قياس، ويُطلب أول قياس", async () => {
    await store({ ...MAN, initialWeightKg: 82 });
    const today = await screenHtml("today");
    expect(today).not.toContain("82 كجم");
    expect(today).toContain("ابدأ بأول قياس");
    await weigh("80");
    expect(await screenHtml("today")).toContain("80 كجم");
  });

  it("الشاشتان تذكران تاريخ القياس الذي حُسب منه الهدف", async () => {
    await store(MAN);
    await testDb().digitalMeasure.create({
      data: {
        orderId,
        recordedOn: "2026-10-05",
        sealedValue: protect(80, `weight:${orderId}:2026-10-05`),
      },
    });
    for (const screen of ["today", "plan"])
      expect(await screenHtml(screen), screen).toMatch(/محسوب من وزنك بتاريخ [^<]*أكتوبر/u);
  });

  it("«خطتي» و«اليوم» يعرضان ناتج وزنه نفسه ويتغيران معه", async () => {
    // حرق دهون، 31-45، نشط، يوم واحد: 80 × 1.9 = 152 جم، و100 × 1.9 = 190 جم
    await store(MAN);
    await weigh("80");
    expect(await screenHtml("plan")).toContain("152 جم");
    expect(await screenHtml("plan")).toContain("1,800 kcal");
    expect(await screenHtml("today")).toContain("0 / 152 جم");
    await weigh("100");
    expect(await screenHtml("plan")).toContain("190 جم");
    expect(await screenHtml("plan")).toContain("2,290 kcal");
    expect(await screenHtml("today")).toContain("0 / 190 جم");
  });

  it.each([
    ["بلا وزن", MAN, undefined, `${t.inputs.weightKg}.`, "/online/week#measurements"],
    [
      "عمر وحركة افتراضيان من الشراء",
      { ...MAN, ageBracket: "18_30", dailyActivity: "moderate" },
      "80",
      `${t.inputs.ageBracket}، ${t.inputs.dailyActivity}.`,
      "/online/account",
    ],
    ["وزن خارج المدى", MAN, "250", t.weightOutOfRange, "/online/week#measurements"],
    ["هدف بلا معادلة", { ...MAN, goal: "لياقة" }, "80", t.unsupportedGoal, "/online/survey"],
  ])("%s: السبب بدل الرقم، والوجبات باقية", async (_name, profile, weight, text, href) => {
    await store(profile);
    if (weight) await weigh(weight);
    for (const screen of ["today", "plan"]) {
      const page = await screenHtml(screen);
      expect(page, screen).toContain(text);
      expect(page, screen).toContain(`href="${href}`);
      expect(page, screen).not.toMatch(/kcal|\d+ جم/u);
    }
    expect(await screenHtml("plan")).toContain("بيض وطماطم");
  });

  it("الحساسية تحجب الأرقام والوجبات معًا", async () => {
    await store({ ...MAN, allergy: "نعم" });
    await weigh("80");
    for (const screen of ["today", "plan"]) {
      const page = await screenHtml(screen);
      expect(page, screen).toContain(online.blockedFood);
      expect(page, screen).not.toMatch(/kcal|\d+ جم/u);
    }
  });

  it("محرر الحساب يؤكد ما اختاره المشترك فقط", async () => {
    await store({ ...MAN, ageBracket: "18_30", dailyActivity: "moderate" });
    await target(portalActions.updatePersonalProfile(form({ gender: "male" })));
    expect((await meta()).confirmedInputs).toEqual([]);
    const chosen = form({ gender: "male", ageBracket: "18_30", dailyActivity: "moderate" });
    await target(portalActions.updatePersonalProfile(chosen));
    expect((await meta()).confirmedInputs).toEqual(["ageBracket", "dailyActivity"]);
    await weigh("80");
    expect(await screenHtml("plan")).toContain("152 جم");
  });
});

it("بطاقات الوجبات بلا سعرات ولا بروتين مختلقة", async () => {
  await store(MAN);
  await weigh("80");
  const plan = await screenHtml("plan");
  expect(plan).toContain("بيض وطماطم");
  // رقم اليوم الواحد فقط: كانت كل وجبة تضيف «~X kcal · Yg بروتين»
  expect(plan.match(/kcal/gu)).toHaveLength(1);
  expect(plan).not.toMatch(/\dg بروتين/u);
});

describe("تجاوز الإدارة", () => {
  async function saveOffer(fields: Record<string, string>) {
    const offer = await testDb().digitalOffer.findFirstOrThrow();
    const saved = updateDigitalOfferContentAction(
      form({
        versionId: offer.versionId,
        accessDays: "42",
        contentJson: JSON.stringify(offer.content),
        ...fields,
      }),
    );
    return target(saved);
  }

  function lastAudit() {
    return testDb().auditLog.findFirstOrThrow({
      where: { action: "online.offer.updated" },
      orderBy: { createdAt: "desc" },
    });
  }

  function adminHtml() {
    return html(AdminPrograms({ searchParams: Promise.resolve({}) }));
  }

  it("رقم قديم كُتب تلقائيًا لا يصل إلى المشترك، ويراه الموظف مع التنبيه", async () => {
    const content = { ...demoProgram, goals: { waterCups: 9, proteinGrams: 143 } };
    await testDb().digitalOffer.updateMany({ data: { content } });
    await store(MAN);
    await weigh("80");
    const plan = await screenHtml("plan");
    expect(plan).toContain("152 جم");
    expect(plan).not.toContain("143");
    const admin = await adminHtml();
    expect(admin).toContain("رقم سابق غير مفعّل");
    expect(admin).toContain("143");
    expect(admin).not.toContain("proteinGrams&quot;");
    // أول حفظ يزيل الرقم القديم من المحتوى، فتبقى قيمته في التدقيق. الحفظ التالي لا يذكره.
    const legacy = { legacyWaterCups: 9, legacyProteinGrams: 143 };
    await saveOffer({});
    expect((await lastAudit()).data).toMatchObject(legacy);
    await saveOffer({});
    expect((await lastAudit()).data).not.toHaveProperty("legacyWaterCups");
  });

  it("الحفظ بلا تجاوز لا يضيف هدفًا، ولو كُتب داخل JSON", async () => {
    const typed = { ...demoProgram, targetOverride: { proteinGrams: 200 } };
    const saved = await saveOffer({ contentJson: JSON.stringify(typed) });
    expect(saved).toContain("saved=1");
    const { content } = await testDb().digitalOffer.findFirstOrThrow();
    expect(content).not.toHaveProperty("goals");
    expect(content).not.toHaveProperty("targetOverride");
  });

  it("التجاوز الصريح يظهر للمشترك بمصدره، وبجانب ناتج المعادلة للموظف، ويُدقَّق قبل وبعد", async () => {
    await store(MAN);
    await weigh("80");
    expect(await saveOffer({ proteinGrams: "140" })).toContain("saved=1");
    expect(await saveOffer({ proteinGrams: "145", waterCups: "12" })).toContain("saved=1");
    for (const screen of ["today", "plan"]) {
      const page = await screenHtml(screen);
      expect(page, screen).toContain("145 جم");
      expect(page.split(t.staffNote), screen).toHaveLength(1 + 2);
    }
    const admin = await adminHtml();
    expect(admin).toContain('value="145"');
    expect(admin).toContain(onlineTargetsAr.formula.replace("{min}", "61").replace("{max}", "210"));
    expect(await lastAudit()).toMatchObject({
      actor: `staff:${staff.id}`,
      data: {
        waterOverrideBefore: null,
        waterOverrideAfter: 12,
        proteinOverrideBefore: 140,
        proteinOverrideAfter: 145,
      },
    });
  });

  it("تجاوز مقبول عند الحفظ لكنه فوق ما تعطيه المعادلة لوزن المشتركة: ترى رقم المعادلة لا رقم الإدارة", async () => {
    await store(WOMAN);
    await weigh("42");
    expect(await saveOffer({ proteinGrams: "140", waterCups: "16" })).toContain("saved=1");
    for (const screen of ["today", "plan"]) {
      const page = await screenHtml(screen);
      expect(page, screen).toContain("71 جم");
      expect(page, screen).not.toContain("140 جم");
      expect(page, screen).not.toContain(t.staffNote);
    }
  });

  it("تجاوز خارج المدى المسموح يُرفض", async () => {
    for (const proteinGrams of ["900", "211", "60"])
      expect(await saveOffer({ proteinGrams }), proteinGrams).toContain("error=invalid");
    for (const waterCups of ["7", "21"])
      expect(await saveOffer({ waterCups }), waterCups).toContain("error=invalid");
    expect(await saveOffer({ proteinGrams: "210", waterCups: "20" })).toContain("saved=1");
    expect(await saveOffer({ waterCups: "abc" })).toContain("error=invalid");
  });

  it("التجاوز لا يعطي رقمًا لمشترك بلا وزن", async () => {
    await store(MAN);
    await saveOffer({ proteinGrams: "145" });
    expect(await screenHtml("plan")).not.toContain("145");
  });
});
