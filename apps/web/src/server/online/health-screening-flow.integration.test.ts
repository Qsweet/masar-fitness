import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { demoProgram } from "@/features/online/demo-program";
import { online } from "@/i18n/dictionaries/online-ar";
import { beforeQuestions, MAN, WOMAN, womanUnasked } from "@/test/health-screening-fixtures";
import {
  closeProgram,
  form,
  jar,
  mockRuntime,
  openProgram,
  paidMember,
  target,
  testDb,
} from "@/test/online-member-harness";

/** تغيّر حالة البوابة: التعبئة والتعديل وتبديل الهوية والحذف والملف التالف (القرار 142). */
let orderId = "";
const logError = vi.fn();

mockRuntime();
vi.doMock("@/server/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: logError },
}));
vi.doMock("@/server/online/offers", () => ({
  onlineOffers: () => Promise.resolve([publicOffer]),
  featuredOffer: () => Promise.resolve(publicOffer),
  onlineOffer: () => Promise.resolve(publicOffer),
  onlineListingPrices: () => Promise.resolve(new Map()),
  onlineContentShared: () => Promise.resolve(true),
}));

const product = { slug: "be-strong", nameAr: "برنامج", summaryAr: "ملخص" };
const publicOffer = {
  accessDays: 42,
  program: demoProgram,
  version: { priceMinor: 100, currency: "SAR", product },
  quote: { total: { amountMinor: 100, currency: "SAR" } },
};

const { issueSessionForOrder } = await import("./auth");
const { readPortal } = await import("./portal");
const { applyAnswers, eraseProfile, updatePersonalProfile } = await import("./portal-actions");
const { saveSurveyStage } = await import("./survey-actions");
const { protect } = await import("./vault");
const { surveyStages } = await import("@/features/online/survey-flow");
const { Store } = await import("@/features/online/store");

beforeAll(openProgram);
afterAll(closeProgram);
beforeEach(async () => {
  logError.mockClear();
  orderId = await paidMember();
  await issueSessionForOrder(orderId);
});

async function write(sealed: string, surveyCompletedAt: Date | null = new Date()) {
  await testDb().digitalEnrollment.update({
    where: { orderId },
    data: { profile: sealed, surveyCompletedAt, profileRevision: { increment: 1 } },
  });
}
const store = (profile: object) => write(protect(profile, `profile:${orderId}`));

async function gate() {
  const { clearance, meta } = await readPortal();
  return [clearance, meta.femaleStage];
}

async function revision(): Promise<string> {
  const row = await testDb().digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
  return String(row.profileRevision);
}

async function saveStage(stage: string, answers: Readonly<Record<string, string | string[]>>) {
  const data = form({ stage, revision: await revision(), consent: "yes" });
  for (const [key, value] of Object.entries(answers))
    for (const entry of [value].flat()) data.append(`answer:${key}`, entry);
  return target(saveSurveyStage(data));
}

const FINISH = { equipment: "بدون أدوات", experience: "مبتدئ", safety: "لا" };

describe("الجنس في الفحص مستقل عن الهوية البصرية", () => {
  it("حامل بلا إجابة تبدّل هويتها إلى «للرجال»: تبقى مغلقة ومرحلتها محفوظة", async () => {
    await store({ ...beforeQuestions, gender: "female", femaleStage: "pregnant" });
    expect(await gate()).toEqual(["incomplete", "pregnant"]);
    await target(updatePersonalProfile(form({ gender: "male", femaleStage: "standard" })));
    expect(await gate()).toEqual(["incomplete", "pregnant"]);
    // وحتى إجابة «ذكر» لا تمحو المرحلة: يُطرح سؤال الحمل
    expect(await saveStage("finish", { ...FINISH, sex: "male" })).toContain("notice=unavailable");
    expect((await gate())[0]).toBe("incomplete");
  });

  it("«للرجال» الافتراضية عند الشراء ليست إجابة", async () => {
    await store(beforeQuestions);
    expect((await gate())[0]).toBe("incomplete");
    await target(updatePersonalProfile(form({ gender: "male" })));
    expect((await gate())[0]).toBe("incomplete");
    expect(await saveStage("finish", FINISH)).toContain("notice=unavailable");
    expect(await saveStage("finish", { ...FINISH, sex: "male" })).toBe("/online/survey/review");
    expect((await gate())[0]).toBe("cleared");
  });

  it("تبديل الهوية لا يفتح لمن أجابت «حامل»", async () => {
    await store({ ...WOMAN, pregnancy: "pregnant", femaleStage: "pregnant" });
    await target(updatePersonalProfile(form({ gender: "male" })));
    expect(await gate()).toEqual(["review", "pregnant"]);
  });
});

describe("إكمال الفحص وتعديله", () => {
  it("«أنثى» تعيد المرحلة بسؤال الحمل، والإجابة تفتح وتغلق وتُعدَّل", async () => {
    await store(beforeQuestions);
    const woman = { ...FINISH, sex: "female" };
    expect(await saveStage("finish", woman)).toBe("/online/survey/finish");
    expect((await gate())[0]).toBe("incomplete");
    expect(await target(applyAnswers(form({ revision: await revision() })))).toBe("/online/survey");

    expect(await saveStage("finish", { ...woman, pregnancy: "pregnant" })).toBe(
      "/online/survey/review",
    );
    expect(await gate()).toEqual(["review", "pregnant"]);
    await saveStage("finish", { ...woman, pregnancy: "undisclosed" });
    expect(await gate()).toEqual(["review", "pregnant"]);
    await saveStage("finish", { ...woman, pregnancy: "none" });
    expect(await gate()).toEqual(["cleared", "standard"]);
  });

  it("إجابة غير معروفة يُعاد سؤالها، فلا حلقة بلا مخرج", async () => {
    await store({ ...WOMAN, pregnancy: "حامل" });
    const apply = () => revision().then((value) => target(applyAnswers(form({ revision: value }))));
    expect(await apply()).toBe("/online/survey");
    await saveStage("finish", { ...FINISH, sex: "female", pregnancy: "none" });
    expect(await apply()).toBe("/online/plan");
    expect((await gate())[0]).toBe("cleared");
  });

  it("حذف الملف يسحب الاجتياز فورًا، ولو بقي كوكي الهوية", async () => {
    await store(WOMAN);
    jar.set("masar_online_gender", "female");
    expect((await gate())[0]).toBe("cleared");
    await target(eraseProfile(form({ confirm: online.deleteProfile })));
    expect((await gate())[0]).toBe("incomplete");
  });

  it("ملف تالف: مغلق ومسجَّل بلا بيانات، وإعادة الاستبيان من البداية تفتحه", async () => {
    await write("not-a-sealed-profile", null);
    expect((await gate())[0]).toBe("incomplete");
    expect(logError).toHaveBeenCalledWith("online.profile_unreadable", { orderId });

    const answers: Readonly<Record<string, string | string[]>> = { ...MAN, avoid: [] };
    for (const { id, fields } of surveyStages) {
      const own = Object.entries(answers).filter(([key]) => fields.some((field) => field === key));
      expect(await saveStage(id, Object.fromEntries(own)), id).not.toContain("notice=");
    }
    expect(await target(applyAnswers(form({ revision: await revision() })))).toBe("/online/plan");
    expect((await gate())[0]).toBe("cleared");
  });
});

describe("ما يخرج من الخادم", () => {
  it("إجابات الفحص مشفّرة ولا تدخل التدقيق ولا التتبع ولا السجل", async () => {
    await store(womanUnasked);
    await saveStage("finish", { ...FINISH, sex: "female", pregnancy: "pregnant" });
    const row = await testDb().digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
    const others = [await testDb().auditLog.findMany(), await testDb().trackingOutbox.findMany()];
    const dump = JSON.stringify([row, others, logError.mock.calls], (_key, value: unknown) =>
      typeof value === "bigint" ? String(value) : value,
    );
    expect(dump).not.toMatch(/حامل|pregnan/u);
  });

  it("صفحة البيع العامة لا تمرر محتوى الجلسات إلى المتصفح", async () => {
    const page = await Store({ preview: false });
    const props = JSON.stringify(page.props);
    expect(props).toContain("be-strong");
    expect(props).not.toMatch(/"(blocks|detail|biomechanics|sessions)"/u);
    for (const session of demoProgram.sessions)
      for (const { detail } of session.blocks) expect(props).not.toContain(detail);
  });
});
