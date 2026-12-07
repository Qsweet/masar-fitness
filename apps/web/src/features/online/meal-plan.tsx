import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { Answers, MealChoice } from "./model";
import styles from "./meal-plan.module.css";

const SLOT_MACRO_ESTIMATE: Readonly<Record<MealChoice["slot"], { kcal: number; protein: number }>> = {
  breakfast: { kcal: 460, protein: 32 },
  lunch: { kcal: 640, protein: 48 },
  dinner: { kcal: 510, protein: 38 },
};

function MealCard({ choice, time }: { choice: MealChoice; time: Answers[MealChoice["slot"]] }) {
  const { slot, meal, matchedFavorites, alternatives } = choice;
  const clock = typeof time === "string" ? time : undefined;
  const est = SLOT_MACRO_ESTIMATE[slot];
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
          <p>{meal.ingredients.join("، ")}</p>
          <div className={styles.choiceReasons}>
            <span>
              {meal.minutes} {t.minute}
            </span>
            <span dir="ltr">
              ~{est.kcal} kcal · {est.protein}g بروتين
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
}: {
  choices: readonly MealChoice[];
  answers: Answers;
  alternate: boolean;
}) {
  return (
    <>
      <ul className={styles.schedule}>
        {choices.map((choice) => (
          <MealCard key={choice.slot} choice={choice} time={answers[choice.slot]} />
        ))}
      </ul>
      {choices.some(({ alternatives }) => alternatives.length > 0) && (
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
