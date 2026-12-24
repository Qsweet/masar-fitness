import { surveyOptionLabel, surveyText } from "@/i18n/dictionaries/online-ar";
import { surveyFlowCopy } from "@/i18n/dictionaries/survey-flow-ar";
import type { FoodOption } from "./food-catalog";
import { FoodPicker, type FoodPickerCopy } from "./food-picker";
import { multipleQuestions, timeQuestions, type Answers, type QuestionKey } from "./model";
import { stageAnswerName } from "./survey-flow";

const FOOD_PICKER_COPY: FoodPickerCopy = {
  search: surveyFlowCopy.search,
  searchHint: surveyFlowCopy.searchHint,
  categories: surveyFlowCopy.categories,
  allFoods: surveyFlowCopy.allFoods,
  selected: surveyFlowCopy.selected,
  remove: surveyFlowCopy.remove,
  otherAvoid: surveyFlowCopy.otherAvoid,
  excludeHelp: surveyFlowCopy.excludeHelp,
  favoritesHelp: surveyFlowCopy.favoritesHelp,
  noResults: surveyFlowCopy.noResults,
};

interface SurveyFieldProps {
  readonly question: QuestionKey;
  readonly answer: Answers[QuestionKey];
  readonly food: readonly FoodOption[];
}

function ChoiceAnswers({ question, answer }: Omit<SurveyFieldProps, "food">) {
  const multiple = multipleQuestions.has(question);
  return (
    <div className="ys-survey-options">
      {surveyText[question][1].map((option) => (
        <label className="ys-option" key={option}>
          <input
            type={multiple ? "checkbox" : "radio"}
            name={stageAnswerName(question)}
            value={option}
            defaultChecked={Array.isArray(answer) ? answer.includes(option) : option === answer}
            required={!multiple}
          />
          <span>
            {question === "cooking" ? `${option} دقيقة` : surveyOptionLabel(question, option)}
          </span>
        </label>
      ))}
    </div>
  );
}

const DEFAULT_TIME_VALUES: Readonly<Partial<Record<QuestionKey, string>>> = {
  wake: "07:00",
  sleep: "23:00",
  breakfast: "08:00",
  lunch: "14:00",
  dinner: "20:00",
  training: "18:00",
};

export function SurveyField({ question, answer, food }: SurveyFieldProps) {
  const [title] = surveyText[question];
  if (timeQuestions.has(question)) {
    const initialTime = typeof answer === "string" ? answer : DEFAULT_TIME_VALUES[question];
    return (
      <label className="ys-time-field">
        <span>{title}</span>
        <input type="time" name={stageAnswerName(question)} required defaultValue={initialTime} />
      </label>
    );
  }
  return (
    <fieldset className="ys-survey-field">
      <legend>{title}</legend>
      {question === "foods" || question === "avoid" ? (
        <FoodPicker
          key={question}
          question={question}
          initial={Array.isArray(answer) ? answer : []}
          options={food}
          copy={FOOD_PICKER_COPY}
        />
      ) : (
        <ChoiceAnswers question={question} answer={answer} />
      )}
    </fieldset>
  );
}
