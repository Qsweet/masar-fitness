import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { Answers, MealChoice } from "./model";
import styles from "./meal-plan.module.css";

const SLOT_SHARE: Readonly<Record<MealChoice["slot"], number>> = {
  breakfast: 0.28,
  lunch: 0.4,
  dinner: 0.32,
};
const DEFAULT_DAILY_KCAL = 1650;
const DEFAULT_DAILY_PROTEIN = 120;
const ROUND_TEN = 10;

function slotMacros(slot: MealChoice["slot"], dailyCalories: number, dailyProtein: number) {
  const share = SLOT_SHARE[slot];
  return {
    kcal: Math.round((dailyCalories * share) / ROUND_TEN) * ROUND_TEN,
    protein: Math.round(dailyProtein * share),
  };
}

function MealCard({
  choice,
  time,
  dailyCalories,
  dailyProtein,
}: {
  choice: MealChoice;
  time: Answers[MealChoice["slot"]];
  dailyCalories: number;
  dailyProtein: number;
}) {
  const { slot, meal, matchedFavorites, alternatives } = choice;
  const clock = typeof time === "string" ? time : undefined;
  const est = slotMacros(slot, dailyCalories, dailyProtein);
  return (
    <li className={styles.meal}>
      <div className={styles.mealHeader}>
        <span>{t[slot]}</span>
        {clock && (
          <time className={styles.clock} dateTime={clock} dir="ltr">
            {clock}
          </time>
        )}
      </div>
      {meal ? (
        <>
          <h3>{meal.title}</h3>
          <ul className={styles.ingredients} aria-label="المكونات">
            {meal.ingredients.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <div className={styles.choiceReasons}>
            <span className={styles.macroPill} dir="ltr">
              ~{est.kcal} kcal · {est.protein}g بروتين
            </span>
            <span>
              {meal.minutes} {t.minute}
            </span>
            <span>
              {matchedFavorites.length > 0 ? (
                <>
                  {foodText.whyMatch} <b>{matchedFavorites.join("، ")}</b>
                </>
              ) : (
                foodText.withinTime
              )}
            </span>
          </div>
        </>
      ) : (
        <p>{t.noMeal}</p>
      )}
      {alternatives.length > 0 && <MealAlternatives meals={alternatives} />}
    </li>
  );
}

function MealAlternatives({ meals }: { meals: MealChoice["alternatives"] }) {
  return (
    <details className={styles.alternatives}>
      <summary>{foodText.otherOptions}</summary>
      <ul>
        {meals.map(({ key, title, minutes, ingredients }) => (
          <li key={key}>
            <div>
              <b>{title}</b>
              <small>{ingredients.join("، ")}</small>
            </div>
            <span>
              {minutes} {t.minute}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function MealPlan({
  choices,
  answers,
  alternate,
  dailyCalories = DEFAULT_DAILY_KCAL,
  dailyProtein = DEFAULT_DAILY_PROTEIN,
  hideToggle = false,
}: {
  choices: readonly MealChoice[];
  answers: Answers;
  alternate: boolean;
  dailyCalories?: number;
  dailyProtein?: number;
  hideToggle?: boolean;
}) {
  return (
    <>
      <ul className={styles.schedule}>
        {choices.map((choice) => (
          <MealCard
            key={choice.slot}
            choice={choice}
            time={answers[choice.slot]}
            dailyCalories={dailyCalories}
            dailyProtein={dailyProtein}
          />
        ))}
      </ul>
      {!hideToggle && choices.some(({ alternatives }) => alternatives.length > 0) && (
        <form method="get" action="/online/plan">
          <button
            className="mo-secondary"
            type="submit"
            name="alternate"
            value={alternate ? "0" : "1"}
          >
            {alternate ? t.originalMeals : t.alternateMeals}
          </button>
        </form>
      )}
    </>
  );
}
