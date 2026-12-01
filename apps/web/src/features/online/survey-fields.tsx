import { surveyText } from "@/i18n/dictionaries/online-ar";
import type { FoodOption } from "./food-catalog";
import { FoodPicker } from "./food-picker";
import { multipleQuestions, timeQuestions, type Answers, type QuestionKey } from "./model";
import { stageAnswerName } from "./survey-flow";

interface SurveyFieldProps {
  readonly question: QuestionKey;
  readonly answer: Answers[QuestionKey];
  readonly food: readonly FoodOption[];
}

function ChoiceAnswers({ question, answer }: Omit<SurveyFieldProps, "food">) {
  const multiple = multipleQuestions.has(question);
  return (
    <div className="azm-survey-options">
      {surveyText[question][1].map((option) => (
        <label className="azm-option" key={option}>
          <input
            type={multiple ? "checkbox" : "radio"}
            name={stageAnswerName(question)}
            value={option}
            defaultChecked={Array.isArray(answer) ? answer.includes(option) : option === answer}
            required={!multiple}
          />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

export function SurveyField({ question, answer, food }: SurveyFieldProps) {
  const [title] = surveyText[question];
  if (timeQuestions.has(question)) {
    return (
      <label className="azm-time-field">
        <span>{title}</span>
        <input
          type="time"
          name={stageAnswerName(question)}
          required
          defaultValue={typeof answer === "string" ? answer : undefined}
        />
      </label>
    );
  }
  return (
    <fieldset className="azm-survey-field">
      <legend>{title}</legend>
      {question === "foods" || question === "avoid" ? (
        <FoodPicker
          key={question}
          question={question}
          initial={Array.isArray(answer) ? answer : []}
          options={food}
        />
      ) : (
        <ChoiceAnswers question={question} answer={answer} />
      )}
    </fieldset>
  );
}
