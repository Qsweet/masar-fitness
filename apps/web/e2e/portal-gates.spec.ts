import { resolveNutritionTargets } from "@masar/domain";
import { expect, type Page } from "@playwright/test";
import {
  healthGateText,
  PREGNANCY_ANSWERS,
  SEX_ANSWERS,
} from "../src/i18n/dictionaries/health-screening-ar";
import { nutritionText } from "../src/i18n/dictionaries/nutrition-ar";
import { online as t, surveyText } from "../src/i18n/dictionaries/online-ar";
import { surveyFlowCopy } from "../src/i18n/dictionaries/survey-flow-ar";
import { MAN, WOMAN, womanUnasked } from "../src/test/health-screening-fixtures";
import {
  expectNoTargets,
  expectTargets,
  main,
  NUTRITION_SCREENS,
  test,
  type NutritionScreen,
} from "./portal-checks";
import { signedInMember, type MemberSeed } from "./portal-support";

/**
 * من يُحجب عنه الرقم (القراران 142 و145). كل المدخلات الغذائية موجودة لغير «بلا ملف»، والوزن مسجَّل،
 * فغياب الرقم سببه البوابة نفسها.
 */
const WEIGHT = 80;

const INCOMPLETE: Readonly<Record<string, MemberSeed>> = {
  "لم يبدأ الاستبيان": { profile: null },
  "بيانات الشراء وحدها": { profile: { gender: "male" }, confirmed: false },
  "سؤال السلامة بلا إجابة": { profile: { ...MAN, safety: undefined } },
  "أنثى لم تُسأل عن الحمل": { profile: womanUnasked },
  "أجاب ولم يؤكد": { profile: MAN, confirmed: false },
};
const REVIEW: Readonly<Record<string, MemberSeed>> = {
  حامل: { profile: { ...WOMAN, pregnancy: "pregnant" } },
  "بعد الولادة أو مرضعة": { profile: { ...WOMAN, pregnancy: "postpartum" } },
  "لم تفصح عن الحمل": { profile: { ...WOMAN, pregnancy: "undisclosed" } },
  "إصابة أو تعليمات مختص": { profile: { ...MAN, safety: "نعم" } },
};
const FOOD_BLOCKED: Readonly<Record<string, MemberSeed>> = {
  حساسية: { profile: { ...MAN, allergy: "نعم" } },
  "عدم تحمّل غير مؤكد": { profile: { ...MAN, intolerance: "غير متأكد" } },
};

async function openScreen(page: Page, screen: NutritionScreen): Promise<void> {
  const response = await page.goto(`/online/${screen}`);
  expect(response?.status()).toBe(200);
  await expect(main(page)).toBeVisible();
}

for (const [who, seed] of Object.entries(INCOMPLETE)) {
  test(`يُطلب منه إكمال بياناته بلا رقم: ${who}`, async ({ page, db, origin }) => {
    await signedInMember(page, db, origin, { ...seed, weightKg: WEIGHT });
    for (const screen of NUTRITION_SCREENS) {
      await openScreen(page, screen);
      await expect(main(page).getByText(healthGateText.incomplete)).toBeVisible();
      await expect(
        main(page).getByRole("link", { name: healthGateText.incompleteAction }),
      ).toHaveAttribute("href", "/online/survey");
      await expectNoTargets(page);
    }
  });
}

for (const [who, seed] of Object.entries(REVIEW)) {
  test(`محجوب بإجابة السلامة بلا رقم: ${who}`, async ({ page, db, origin }) => {
    await signedInMember(page, db, origin, { ...seed, weightKg: WEIGHT });
    for (const screen of NUTRITION_SCREENS) {
      await openScreen(page, screen);
      await expect(main(page).getByText(healthGateText.review)).toBeVisible();
      await expectNoTargets(page);
    }
  });
}

for (const [who, seed] of Object.entries(FOOD_BLOCKED)) {
  test(`التمرين مفتوح والغذاء محجوب بلا رقم: ${who}`, async ({ page, db, origin }) => {
    await signedInMember(page, db, origin, { ...seed, weightKg: WEIGHT });
    for (const screen of NUTRITION_SCREENS) {
      await openScreen(page, screen);
      await expect(main(page).getByText(t.blockedFood).first()).toBeVisible();
      await expect(main(page).getByText(healthGateText.title)).toHaveCount(0);
      await expectNoTargets(page);
    }
  });
}

test("بلا وزن مسجَّل: يُذكر الناقص ورابطه بلا رقم، ولو ضبط الفريق هدفًا", async ({
  page,
  db,
  origin,
}) => {
  await signedInMember(page, db, origin, { profile: MAN, override: { proteinGrams: 145 } });
  for (const screen of NUTRITION_SCREENS) {
    await openScreen(page, screen);
    await expect(main(page).getByText(`${nutritionText.incomplete} الوزن.`)).toBeVisible();
    await expect(
      main(page).getByRole("link", { name: nutritionText.actions.weight }),
    ).toHaveAttribute("href", "/online/week#measurements");
    await expectNoTargets(page);
  }
});

type Question = keyof typeof surveyText;

async function choose(page: Page, question: Question, option: string): Promise<void> {
  const group = page.getByRole("group", { name: surveyText[question][0], exact: true });
  await group.getByText(option, { exact: true }).click();
  await expect(group.getByLabel(option, { exact: true })).toBeChecked();
}

async function next(page: Page, stage: string): Promise<void> {
  await page.getByRole("button", { name: t.next }).click();
  await expect(page).toHaveURL(new RegExp(`/online/survey/${stage}$`, "u"));
}

/** الاستبيان كله بالواجهة حتى سؤال الجنس في المرحلة الأخيرة. */
async function fillSurvey(page: Page): Promise<void> {
  await page.goto("/online/today");
  await page.getByRole("link", { name: healthGateText.incompleteAction }).click();
  await expect(page).toHaveURL(/\/online\/survey\/start$/);
  await choose(page, "goal", "بناء العضل");
  await choose(page, "routine", "عمل");
  await page.getByLabel(t.profileConsent).check();
  await next(page, "rhythm");
  await next(page, "meal-times");
  await choose(page, "snacks", "لا");
  await choose(page, "cooking", "30 دقيقة");
  await next(page, "favorites");
  await next(page, "exclude");
  await next(page, "food-safety");
  await choose(page, "allergy", "لا");
  await choose(page, "intolerance", "لا");
  await next(page, "training");
  await choose(page, "days", "أحد");
  await choose(page, "days", "ثلاثاء");
  await next(page, "finish");
  await choose(page, "equipment", "بدون أدوات");
  await choose(page, "experience", "مبتدئ");
  await choose(page, "safety", "لا");
}

async function toReview(page: Page): Promise<void> {
  await page.getByRole("button", { name: surveyFlowCopy.finish }).click();
}

test("مشترك جديد يكمل كل شيء بالواجهة حتى يرى رقمه", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin);
  await fillSurvey(page);
  await choose(page, "sex", SEX_ANSWERS.male);
  await toReview(page);
  await expect(page).toHaveURL(/\/online\/survey\/review$/);
  await page.getByRole("button", { name: t.apply }).click();

  await expect(page).toHaveURL(/\/online\/plan$/);
  await expect(main(page).getByText(nutritionText.incomplete)).toContainText(
    "الوزن، الفئة العمرية، نمط الحركة اليومية.",
  );
  await expectNoTargets(page);

  await page.getByRole("link", { name: nutritionText.actions.weight }).click();
  await page.getByRole("textbox", { name: t.weight }).fill("٧٨٫٥");
  await page.getByLabel(t.weightConsent).check();
  await page.getByRole("button", { name: /حفظ قياس اليوم/u }).click();
  await expect(page).toHaveURL(/\/online\/week\?notice=saved$/);

  await page.goto("/online/account");
  const age = page.getByRole("radiogroup", { name: "الفئة العمرية" }).getByRole("radio");
  const activity = page.getByRole("radiogroup", { name: /الحركة اليومية/u }).getByRole("radio");
  await age.nth(1).click();
  await activity.nth(2).click();
  await page.getByRole("button", { name: /حفظ التخصيص/u }).click();
  await expect(page).toHaveURL(/\/online\/today\?notice=saved$/);

  const result = resolveNutritionTargets({
    sex: "male",
    goal: "muscle",
    ageBracket: "31_45",
    dailyActivity: "active",
    weightKg: 78.5,
    trainingDays: 2,
  });
  if (result.status !== "ready") throw new Error(result.status);
  await expectTargets(page, "today", result.targets);
  await openScreen(page, "plan");
  await expectTargets(page, "plan", result.targets);
});

test("من تجيب «أنثى» تُسأل عن الحمل، و«حامل» تغلق البوابة", async ({ page, db, origin }) => {
  await signedInMember(page, db, origin, { weightKg: WEIGHT });
  await fillSurvey(page);
  await choose(page, "sex", SEX_ANSWERS.female);
  await toReview(page);
  await expect(page).toHaveURL(/\/online\/survey\/finish$/);
  await choose(page, "pregnancy", PREGNANCY_ANSWERS.pregnant);
  await toReview(page);
  await page.getByRole("button", { name: t.apply }).click();
  await expect(page).toHaveURL(/\/online\/plan$/);
  await expect(main(page).getByText(healthGateText.review)).toBeVisible();
  await expectNoTargets(page);
});
