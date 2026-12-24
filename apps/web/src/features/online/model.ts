import type { FemaleStage } from "@masar/domain";
import { z } from "zod";
import { surveyText } from "@/i18n/dictionaries/online-ar";
import { foodIdentity, OTHER_FOOD_OPTION, type FoodOption } from "./food-catalog";

const CONTENT_LIMITS = {
  title: 100,
  sessionMinutes: 180,
  blocks: 25,
  sessions: 90,
  meals: 100,
  supplements: 40,
  terms: 5000,
} as const;

export const MEASURE_RANGE = { minKg: 20, maxKg: 400 } as const;
export const EMAIL_LENGTH_MAX = 254;
const GOAL_LIMITS = {
  minWater: 4,
  maxWater: 24,
  minProtein: 40,
  maxProtein: 350,
  minRestSec: 15,
  maxRestSec: 300,
  maxImagePath: 200,
} as const;

const LOCAL_IMAGE_PATH = /^\/[a-zA-Z0-9/_.-]+$/;

const sessionBiomechanicsSchema = z
  .object({
    primaryMuscles: z.string().min(1).max(CONTENT_LIMITS.title),
    secondaryMuscles: z.string().min(1).max(CONTENT_LIMITS.title),
    prescription: z.string().min(1).max(CONTENT_LIMITS.title),
    defaultRestSeconds: z.number().int().min(GOAL_LIMITS.minRestSec).max(GOAL_LIMITS.maxRestSec),
    cues: z.tuple([
      z.string().min(1).max(CONTENT_LIMITS.title),
      z.string().min(1).max(CONTENT_LIMITS.title),
      z.string().min(1).max(CONTENT_LIMITS.title),
    ]),
  })
  .optional();

export const programSchema = z
  .object({
    sessions: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z0-9-]{1,40}$/),
          title: z.string().min(1).max(CONTENT_LIMITS.title),
          minutes: z.number().int().min(1).max(CONTENT_LIMITS.sessionMinutes),
          blocks: z
            .array(z.object({ title: z.string(), detail: z.string() }))
            .min(1)
            .max(CONTENT_LIMITS.blocks),
          imageUrl: z.string().regex(LOCAL_IMAGE_PATH).max(GOAL_LIMITS.maxImagePath).optional(),
          biomechanics: sessionBiomechanicsSchema,
        }),
      )
      .max(CONTENT_LIMITS.sessions)
      .refine((sessions) => new Set(sessions.map((s) => s.key)).size === sessions.length),
    meals: z
      .array(
        z.object({
          key: z.string(),
          slot: z.enum(["breakfast", "lunch", "dinner"]),
          title: z.string(),
          ingredients: z.array(z.string()).min(1),
          minutes: z.number().int().positive(),
        }),
      )
      .max(CONTENT_LIMITS.meals),
    /** قديم: كان يُكتب مع كل حفظ من الإدارة ولو لم يقصده أحد. يُعرض للموظف فقط ولا يصل إلى مشترك. */
    goals: z
      .object({
        waterCups: z.number().int().min(GOAL_LIMITS.minWater).max(GOAL_LIMITS.maxWater),
        proteinGrams: z.number().int().min(GOAL_LIMITS.minProtein).max(GOAL_LIMITS.maxProtein),
      })
      .optional(),
    /** تجاوز صريح من الإدارة لنتيجة المعادلة (القرار 145). الحقل الغائب يعني المعادلة. */
    targetOverride: z
      .object({
        waterCups: z.number().int().min(GOAL_LIMITS.minWater).max(GOAL_LIMITS.maxWater).optional(),
        proteinGrams: z
          .number()
          .int()
          .min(GOAL_LIMITS.minProtein)
          .max(GOAL_LIMITS.maxProtein)
          .optional(),
      })
      .optional(),
    supplements: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z0-9-]{1,40}$/),
          name: z.string().min(1).max(CONTENT_LIMITS.title),
          timing: z.string().min(1).max(CONTENT_LIMITS.title),
          note: z.string().max(CONTENT_LIMITS.title).optional(),
        }),
      )
      .max(CONTENT_LIMITS.supplements)
      .optional(),
    terms: z.string().min(1).max(CONTENT_LIMITS.terms),
  })
  .refine(
    (program) =>
      program.sessions.length > 0 ||
      program.meals.length > 0 ||
      (program.supplements?.length ?? 0) > 0,
    { error: "Program must include at least one session, meal, or supplement." },
  );

export type Program = z.infer<typeof programSchema>;
export type QuestionKey = keyof typeof surveyText;
export type Answers = Partial<Record<QuestionKey, string | string[]>>;
export const questions = Object.keys(surveyText) as QuestionKey[];
export const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const timeQuestions = new Set<QuestionKey>([
  "wake",
  "sleep",
  "breakfast",
  "lunch",
  "dinner",
  "training",
]);
export const multipleQuestions = new Set<QuestionKey>(["foods", "avoid", "days"]);

function parseFoodAnswer(
  key: "foods" | "avoid",
  values: readonly string[],
  foodOptions: readonly FoodOption[],
): string[] | undefined {
  const unknown = foodIdentity(OTHER_FOOD_OPTION.value);
  const available = new Map(foodOptions.map(({ value }) => [foodIdentity(value), value]));
  available.delete(unknown);
  if (key === "avoid") available.set(unknown, OTHER_FOOD_OPTION.value);
  const selected = new Set<string>();
  for (const value of values) {
    const known = available.get(foodIdentity(value));
    if (known === undefined) return undefined;
    selected.add(known);
  }
  return [...selected];
}

function parseListedAnswer(
  key: QuestionKey,
  values: readonly string[],
): string | string[] | undefined {
  const options: readonly string[] = surveyText[key][1];
  if (values.length > options.length || values.some((value) => !options.includes(value))) {
    return undefined;
  }
  if (multipleQuestions.has(key)) return [...new Set(values)];
  return values.length === 1 ? values[0] : undefined;
}

export function parseAnswer(
  key: QuestionKey,
  values: readonly string[],
  foodOptions?: readonly FoodOption[],
): string | string[] | undefined {
  if (timeQuestions.has(key)) {
    return values.length === 1 && timePattern.test(values[0] ?? "") ? values[0] : undefined;
  }
  if ((key === "foods" || key === "avoid") && foodOptions !== undefined) {
    return parseFoodAnswer(key, values, foodOptions);
  }
  return parseListedAnswer(key, values);
}

/** أسئلة السلامة: خياراتها ثابتة، وإجابة خارجها كأنها غير موجودة فيُعاد السؤال. */
const SCREENING_QUESTIONS: ReadonlySet<QuestionKey> = new Set(["safety", "sex", "pregnancy"]);

export function hasAnswer(key: QuestionKey, answers: Answers): boolean {
  const answer = answers[key];
  if (answer === undefined || !SCREENING_QUESTIONS.has(key)) return answer !== undefined;
  const options: readonly string[] = surveyText[key][1];
  return typeof answer === "string" && options.includes(answer);
}

/**
 * سؤال الحمل لمن أجابت أنها أنثى. ويظهر أيضًا لمن له إجابة حمل أو مرحلة محفوظة أيًّا كان الجنس،
 * وإلا أغلقتا البوابة بلا سؤال يستطيع تعديله.
 */
export function asksQuestion(
  key: QuestionKey,
  answers: Answers,
  femaleStage: FemaleStage | undefined,
): boolean {
  return (
    key !== "pregnancy" ||
    answers.sex === "female" ||
    answers.pregnancy !== undefined ||
    (femaleStage ?? "standard") !== "standard"
  );
}

export function completedSurvey(answers: Answers, femaleStage: FemaleStage | undefined): boolean {
  return questions.every(
    (key) => !asksQuestion(key, answers, femaleStage) || hasAnswer(key, answers),
  );
}

/** ما تحتاجه الوجبات من الاستبيان. أسئلة السلامة البدنية تحكمها البوابة لا هذه الدالة. */
function mealSurveyCompleted(answers: Answers): boolean {
  return questions.every((key) => SCREENING_QUESTIONS.has(key) || hasAnswer(key, answers));
}

export function foodNeedsReview(answers: Answers): boolean {
  const avoided = Array.isArray(answers.avoid) ? answers.avoid : [answers.avoid ?? ""];
  const unknown = foodIdentity(OTHER_FOOD_OPTION.value);
  return (
    answers.allergy !== "لا" ||
    answers.intolerance !== "لا" ||
    avoided.some((food) => foodIdentity(food) === unknown)
  );
}

type Meal = Program["meals"][number];

interface RankedMeal {
  readonly meal: Meal;
  readonly matchedFavorites: readonly string[];
}

function preferentialMatch(meal: Meal, favorites: ReadonlySet<string>): RankedMeal {
  const matched = new Map<string, string>();
  for (const ingredient of meal.ingredients) {
    const identity = foodIdentity(ingredient);
    if (favorites.has(identity)) matched.set(identity, ingredient);
  }
  return { meal, matchedFavorites: [...matched.values()] };
}

export interface MealChoice {
  readonly slot: Meal["slot"];
  readonly meal: Meal | undefined;
  readonly matchedFavorites: readonly string[];
  readonly alternatives: readonly Meal[];
}

export function chooseMeals(
  meals: Program["meals"],
  answers: Answers,
  alternate: boolean,
): MealChoice[] {
  if (!mealSurveyCompleted(answers) || foodNeedsReview(answers)) return [];
  const avoid = new Set(Array.isArray(answers.avoid) ? answers.avoid.map(foodIdentity) : []);
  const favorites = new Set(Array.isArray(answers.foods) ? answers.foods.map(foodIdentity) : []);
  const cookMinutes = Number(answers.cooking);
  return (["breakfast", "lunch", "dinner"] as const).map((slot) => {
    const suitable = meals
      .filter(
        (meal) =>
          meal.slot === slot &&
          meal.minutes <= cookMinutes &&
          !meal.ingredients.some((ingredient) => avoid.has(foodIdentity(ingredient))),
      )
      .map((meal) => preferentialMatch(meal, favorites))
      .sort((left, right) => right.matchedFavorites.length - left.matchedFavorites.length);
    const selected = (alternate ? suitable[1] : undefined) ?? suitable[0];
    return {
      slot,
      meal: selected?.meal,
      matchedFavorites: selected?.matchedFavorites ?? [],
      alternatives: suitable.filter((choice) => choice !== selected).map(({ meal }) => meal),
    };
  });
}
