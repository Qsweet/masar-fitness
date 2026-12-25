import type { FemaleStage } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { online as t, surveyOptionLabel, surveyText } from "@/i18n/dictionaries/online-ar";
import { surveyFlowCopy as copy } from "@/i18n/dictionaries/survey-flow-ar";
import { requireEnrollment } from "@/server/online/auth";
import { hasSurveyConsent, readMemberProfile } from "@/server/online/portal";
import { applyAnswers } from "@/server/online/portal-actions";
import { saveSurveyStage } from "@/server/online/survey-actions";
import { getSurveyFoodCatalog } from "@/server/online/survey-content";
import type { FoodOption } from "./food-catalog";
import { MemberForm } from "./member-form";
import type { Answers, QuestionKey } from "./model";
import { SurveyField } from "./survey-fields";
import {
  resolveSurveyStage,
  resumeSurveyStage,
  stageAllowed,
  stageComplete,
  stageFields,
  surveyStageHref,
  surveyStages,
  type SurveyStage,
} from "./survey-flow";
import "./survey.css";

export async function Survey({
  step,
  fromReview,
}: {
  step: string | undefined;
  fromReview: boolean;
}) {
  const enrollment = await requireEnrollment();
  const { answers, meta } = readMemberProfile(enrollment.orderId, enrollment.profile);
  const { femaleStage } = meta;
  const resume = resumeSurveyStage(answers, femaleStage);
  const revision = enrollment.profileRevision;
  if (step === undefined) redirect(surveyStageHref(resume));
  if (step === "review") {
    if (resume !== undefined) redirect(surveyStageHref(resume));
    return <SurveyReview answers={answers} femaleStage={femaleStage} revision={revision} />;
  }

  const stage = resolveSurveyStage(step);
  if (!stage || !stageAllowed(stage, answers, femaleStage)) redirect(surveyStageHref(resume));
  if (step !== stage.id) redirect(surveyStageHref(stage, fromReview));
  return (
    <SurveyStagePage
      stage={stage}
      answers={answers}
      femaleStage={femaleStage}
      revision={revision}
      askConsent={!hasSurveyConsent(answers)}
      fromReview={fromReview && resume === undefined}
      food={getSurveyFoodCatalog(stage, enrollment.offer.content, answers)}
    />
  );
}

interface MemberAnswers {
  readonly answers: Answers;
  readonly femaleStage: FemaleStage | undefined;
}

function SurveyProgress({ stage, answers, femaleStage }: MemberAnswers & { stage?: SurveyStage }) {
  const complete = surveyStages.filter((node) => stageComplete(node, answers, femaleStage)).length;
  const index = stage === undefined ? surveyStages.length : surveyStages.indexOf(stage) + 1;
  return (
    <section className="ys-progress" aria-label={copy.progress}>
      <div className="ys-progress-meter">
        <p>
          <strong>
            {copy.stage} {index}
          </strong>{" "}
          {copy.of} {surveyStages.length}
        </p>
        <progress aria-label={copy.progress} value={complete} max={surveyStages.length} />
      </div>
      {/* تُمرَّر أفقيًا على الهاتف (survey.css) ولا رابط داخلها: التركيز لها نفسها لتمرَّر بالأسهم */}
      <ol className="ys-progress-stages" tabIndex={0} aria-label={copy.progress}>
        {surveyStages.map((node) => (
          <li
            key={node.id}
            aria-current={node === stage ? "step" : undefined}
            data-state={
              node === stage
                ? "current"
                : stageComplete(node, answers, femaleStage)
                  ? "done"
                  : "pending"
            }
          >
            {copy.stageCopy[node.id].short}
          </li>
        ))}
      </ol>
    </section>
  );
}

function SurveyAside({ foodStage }: { foodStage: boolean }) {
  return (
    <aside className="ys-survey-aside">
      {foodStage && (
        <figure className="ys-food-illustration">
          <Image
            src="/online/yalla-start-table.webp"
            alt={copy.foodPhotoAlt}
            width={528}
            height={352}
            sizes="(max-width: 760px) 92vw, 30vw"
          />
          <figcaption>
            <strong>{copy.mealImageTitle}</strong>
            <p>{copy.mealImageDescription}</p>
          </figcaption>
        </figure>
      )}
    </aside>
  );
}

interface StagePageProps extends MemberAnswers {
  readonly stage: SurveyStage;
  readonly revision: number;
  readonly askConsent: boolean;
  readonly fromReview: boolean;
  readonly food: readonly FoodOption[];
}

function StageForm(props: StagePageProps) {
  const { stage, answers, femaleStage, revision, askConsent, fromReview, food } = props;
  const index = surveyStages.indexOf(stage);
  const previous = surveyStages[index - 1];
  const last = stage === surveyStages.at(-1);
  return (
    <MemberForm className="mo-form ys-survey-form" action={saveSurveyStage}>
      <input type="hidden" name="stage" value={stage.id} />
      <input type="hidden" name="revision" value={revision} />
      {fromReview && <input type="hidden" name="return" value="review" />}
      <div className="ys-field-grid">
        {stageFields(stage, answers, femaleStage).map((question) => (
          <SurveyField key={question} question={question} answer={answers[question]} food={food} />
        ))}
      </div>
      {askConsent && (
        <label className="mo-tick ys-survey-consent">
          <input type="checkbox" name="consent" value="yes" required />
          {t.profileConsent}
        </label>
      )}
      <div className="ys-save-row">
        <button className="mo-primary">{last || fromReview ? copy.finish : t.next}</button>
        <button type="submit" name="intent" value="exit" formNoValidate className="mo-secondary">
          {copy.saveLater}
        </button>
        {fromReview && (
          <Link className="mo-link" href={surveyStageHref()}>
            {t.review}
          </Link>
        )}
        {!fromReview && previous && (
          <Link className="mo-link" href={surveyStageHref(previous)}>
            {t.back}
          </Link>
        )}
      </div>
      <p className="ys-save-note">{copy.savedEachStage}</p>
    </MemberForm>
  );
}

function SurveyStagePage(props: StagePageProps) {
  const { stage, answers, femaleStage } = props;
  const current = copy.stageCopy[stage.id];
  const foodStage = stage.id === "favorites" || stage.id === "exclude";
  return (
    <div className="ys-survey">
      <header className="ys-survey-header">
        <p className="ys-survey-eyebrow">{copy.eyebrow}</p>
        <h1>{current.title}</h1>
        <p>{current.description}</p>
      </header>
      <SurveyProgress stage={stage} answers={answers} femaleStage={femaleStage} />
      <div className="ys-survey-layout">
        <StageForm {...props} />
        <SurveyAside foodStage={foodStage} />
      </div>
    </div>
  );
}

function answerText(question: QuestionKey, answers: Answers): string {
  return [answers[question] ?? []]
    .flat()
    .map((option) => surveyOptionLabel(question, option))
    .join("، ");
}

function ReviewStage({ stage, answers, femaleStage }: MemberAnswers & { stage: SurveyStage }) {
  return (
    <section className="ys-review-card" aria-label={copy.stageCopy[stage.id].short}>
      <div className="ys-review-title">
        <h2>{copy.stageCopy[stage.id].short}</h2>
        <Link
          className="mo-link"
          aria-label={`${copy.edit} ${copy.stageCopy[stage.id].short}`}
          href={surveyStageHref(stage, true)}
        >
          {copy.edit}
        </Link>
      </div>
      <dl>
        {stageFields(stage, answers, femaleStage).map((question) => (
          <div key={question}>
            <dt>{surveyText[question][0]}</dt>
            <dd>{answerText(question, answers) || copy.none}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SurveyReview({ answers, femaleStage, revision }: MemberAnswers & { revision: number }) {
  return (
    <div className="ys-survey">
      <header className="ys-survey-header">
        <p className="ys-survey-eyebrow">{copy.eyebrow}</p>
        <h1>{t.review}</h1>
        <p>{copy.reviewIntro}</p>
      </header>
      <SurveyProgress answers={answers} femaleStage={femaleStage} />
      <div className="ys-review-grid">
        {surveyStages.map((stage) => (
          <ReviewStage key={stage.id} stage={stage} answers={answers} femaleStage={femaleStage} />
        ))}
      </div>
      <MemberForm action={applyAnswers} className="ys-save-row ys-review-save">
        <input type="hidden" name="revision" value={revision} />
        <button className="mo-primary">{t.apply}</button>
      </MemberForm>
    </div>
  );
}
