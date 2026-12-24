import {
  resolveNutritionTargets,
  type NutritionAnswers,
  type NutritionOverride,
  type NutritionTargets,
} from "@masar/domain";
import { nutritionText } from "../src/i18n/dictionaries/nutrition-ar";
import { MAN, WOMAN } from "../src/test/health-screening-fixtures";
import { expect } from "@playwright/test";
import { expectTargets, main, NUTRITION_SCREENS, test } from "./portal-checks";
import { signedInMember } from "./portal-support";

/** أرقام «اليوم» و«الخطة» هي ناتج `resolveNutritionTargets` لإجابات المشترك (القرار 145)، محسوبًا هنا لا مكتوبًا. */
interface Case {
  /** ما حُفظ في ملف المشترك. */
  readonly profile: Readonly<Record<string, unknown>>;
  /** المدخلات نفسها كما تأخذها المعادلة. */
  readonly answers: NutritionAnswers & { readonly weightKg: number };
}

const CASES: Readonly<Record<string, Case>> = {
  "رجل، حرق دهون": {
    profile: MAN,
    answers: {
      sex: "male",
      goal: "fat_loss",
      ageBracket: "31_45",
      dailyActivity: "active",
      weightKg: 80,
      trainingDays: 1,
    },
  },
  "امرأة، بناء عضل": {
    profile: {
      ...WOMAN,
      goal: "بناء العضل",
      ageBracket: "46_plus",
      dailyActivity: "desk",
      days: ["أحد", "ثلاثاء", "خميس"],
    },
    answers: {
      sex: "female",
      goal: "muscle",
      ageBracket: "46_plus",
      dailyActivity: "desk",
      weightKg: 61.5,
      trainingDays: 3,
    },
  },
  "رجل، قوة، عمر وحركة أكّدهما": {
    profile: {
      ...MAN,
      goal: "قوة",
      ageBracket: "18_30",
      dailyActivity: "moderate",
      confirmedInputs: ["ageBracket", "dailyActivity"],
      days: ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس"],
    },
    answers: {
      sex: "male",
      goal: "strength",
      ageBracket: "18_30",
      dailyActivity: "moderate",
      weightKg: 104,
      trainingDays: 5,
    },
  },
};

function targetsFor(answers: NutritionAnswers, override?: NutritionOverride): NutritionTargets {
  const result = resolveNutritionTargets(answers, override);
  if (result.status !== "ready") throw new Error(`المجال لا يعطي رقمًا: ${result.status}`);
  return result.targets;
}

for (const [who, { profile, answers }] of Object.entries(CASES)) {
  test(`الأرقام ناتج المجال: ${who}`, async ({ page, db, origin }) => {
    await signedInMember(page, db, origin, { profile, weightKg: answers.weightKg });
    for (const screen of NUTRITION_SCREENS) {
      await page.goto(`/online/${screen}`);
      await expectTargets(page, screen, targetsFor(answers));
    }
  });
}

const [man, woman] = [CASES["رجل، حرق دهون"], CASES["امرأة، بناء عضل"]];

test("تجاوز الإدارة داخل مدى المشترك يظهر بقيمته ومصدره", async ({ page, db, origin }) => {
  if (!man) throw new Error("fixture");
  const override = { proteinGrams: 145, waterCups: 12 };
  const targets = targetsFor(man.answers, override);
  // شرط الحالة نفسها: المجال يقبل الرقمين لهذا الوزن، وهما غير رقمي المعادلة
  expect(targets).toMatchObject({ ...override, proteinSource: "staff", waterSource: "staff" });
  expect(targetsFor(man.answers)).not.toMatchObject({ proteinGrams: 145 });
  await signedInMember(page, db, origin, { profile: man.profile, weightKg: 80, override });
  for (const screen of NUTRITION_SCREENS) {
    await page.goto(`/online/${screen}`);
    await expectTargets(page, screen, targets);
    await expect(main(page).getByText(nutritionText.staffNote)).toHaveCount(2);
  }
});

test("تجاوز خارج مدى المشتركة لا يُطبَّق: امرأة 42 كجم و140 جم", async ({ page, db, origin }) => {
  if (!woman) throw new Error("fixture");
  const override = { proteinGrams: 140, waterCups: 16 };
  const answers = { ...woman.answers, weightKg: 42 };
  const targets = targetsFor(answers);
  expect(targetsFor(answers, override)).toEqual(targets);
  await signedInMember(page, db, origin, { profile: woman.profile, weightKg: 42, override });
  for (const screen of NUTRITION_SCREENS) {
    await page.goto(`/online/${screen}`);
    await expectTargets(page, screen, targets);
    await expect(main(page)).not.toContainText("140 جم");
    await expect(main(page).getByText(nutritionText.staffNote)).toHaveCount(0);
  }
});
