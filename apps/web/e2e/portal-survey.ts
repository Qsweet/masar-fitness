import { expect, type Page } from "@playwright/test";
import { online as t, surveyText } from "../src/i18n/dictionaries/online-ar";
import { surveyFlowCopy } from "../src/i18n/dictionaries/survey-flow-ar";

/** أسئلة السلامة والبرنامج بالواجهة. */
type Question = keyof typeof surveyText;

export async function choose(page: Page, question: Question, option: string): Promise<void> {
  const group = page.getByRole("group", { name: surveyText[question][0], exact: true });
  await group.getByText(option, { exact: true }).click();
  await expect(group.getByLabel(option, { exact: true })).toBeChecked();
}

async function next(page: Page, stage: string): Promise<void> {
  await page.getByRole("button", { name: t.next }).click();
  await expect(page).toHaveURL(new RegExp(`/survey/${stage}$`, "u"));
}

/** من المرحلة الأولى حتى سؤال الجنس في الأخيرة، للمشترك ولصاحب التجربة. */
export async function answerSurvey(page: Page): Promise<void> {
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

export async function toReview(page: Page): Promise<void> {
  await page.getByRole("button", { name: surveyFlowCopy.finish }).click();
}
