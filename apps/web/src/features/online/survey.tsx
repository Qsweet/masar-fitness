import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { online as t, surveyText } from "@/i18n/dictionaries/online-ar";
import { surveyFlowCopy as copy } from "@/i18n/dictionaries/survey-flow-ar";
import { requireEnrollment } from "@/server/online/auth";
import { readAnswers } from "@/server/online/portal";
import { applyAnswers } from "@/server/online/portal-actions";
import { saveSurveyStage } from "@/server/online/survey-actions";
import { getSurveyFoodCatalog } from "@/server/online/survey-content";
import type { FoodOption } from "./food-catalog";
import type { Answers } from "./model";
import { SurveyField } from "./survey-fields";
import {
  resolveSurveyStage,
  resumeSurveyStage,
  stageAllowed,
  stageComplete,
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
  const answers = readAnswers(enrollment.orderId, enrollment.profile);
  const resume = resumeSurveyStage(answers);
  const revision = enrollment.profileRevision;
  if (step === undefined) redirect(surveyStageHref(resume));
  if (step === "review") {
    if (resume !== undefined) redirect(surveyStageHref(resume));
    return <SurveyReview answers={answers} revision={revision} />;
  }

  const stage = resolveSurveyStage(step);
  if (!stage || !stageAllowed(stage, answers)) redirect(surveyStageHref(resume));
  if (step !== stage.id) redirect(surveyStageHref(stage, fromReview));
  return (
    <SurveyStagePage
      stage={stage}
      answers={answers}
      revision={revision}
      askConsent={enrollment.profile === null}
      fromReview={fromReview && resume === undefined}
      food={getSurveyFoodCatalog(stage, enrollment.offer.content, answers)}
    />
  );
}

function SurveyProgress({ stage, answers }: { stage?: SurveyStage; answers: Answers }) {
  const complete = surveyStages.filter((node) => stageComplete(node, answers)).length;
  const index = stage === undefined ? surveyStages.length : surveyStages.indexOf(stage) + 1;
  return (
    <section className="azm-progress" aria-label={copy.progress}>
      <div className="azm-progress-meter">
        <p>
          <strong>
            {copy.stage} {index}
          </strong>{" "}
          {copy.of} {surveyStages.length}
        </p>
        <progress aria-label={copy.progress} value={complete} max={surveyStages.length} />
      </div>
      <ol className="azm-progress-stages">
        {surveyStages.map((node) => (
          <li
            key={node.id}
            aria-current={node === stage ? "step" : undefined}
            data-state={
              node === stage ? "current" : stageComplete(node, answers) ? "done" : "pending"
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
    <aside className="azm-survey-aside">
      {foodStage && (
        <figure className="azm-food-illustration">
          <Image
            src="/online/azm-table.webp"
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
      <div className="azm-survey-help">
        <p>{copy.programReady}</p>
        <Link className="mo-link" href="/online/today">
          {t.today}
        </Link>
      </div>
    </aside>
  );
}

interface StagePageProps {
  readonly stage: SurveyStage;
  readonly answers: Answers;
  readonly revision: number;
  readonly askConsent: boolean;
  readonly fromReview: boolean;
  readonly food: readonly FoodOption[];
}

function StageForm({ stage, answers, revision, askConsent, fromReview, food }: StagePageProps) {
  const index = surveyStages.indexOf(stage);
  const previous = surveyStages[index - 1];
  const last = stage === surveyStages.at(-1);
  return (
    <form className="mo-form azm-survey-form" action={saveSurveyStage}>
      <input type="hidden" name="stage" value={stage.id} />
      <input type="hidden" name="revision" value={revision} />
      {fromReview && <input type="hidden" name="return" value="review" />}
      <div className="azm-field-grid">
        {stage.fields.map((question) => (
          <SurveyField key={question} question={question} answer={answers[question]} food={food} />
        ))}
      </div>
      {askConsent && (
        <label className="mo-tick azm-survey-consent">
          <input type="checkbox" name="consent" value="yes" required />
          {t.profileConsent}
        </label>
      )}
      <div className="azm-save-row">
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
      <p className="azm-save-note">{copy.savedEachStage}</p>
    </form>
  );
}

function SurveyStagePage(props: StagePageProps) {
  const { stage, answers } = props;
  const current = copy.stageCopy[stage.id];
  const foodStage = stage.id === "favorites" || stage.id === "exclude";
  return (
    <div className="azm-survey">
      <header className="azm-survey-header">
        <p className="azm-survey-eyebrow">{copy.eyebrow}</p>
        <h1>{current.title}</h1>
        <p>{current.description}</p>
      </header>
      <SurveyProgress stage={stage} answers={answers} />
      <div className="azm-survey-layout">
        <StageForm {...props} />
        <SurveyAside foodStage={foodStage} />
      </div>
    </div>
  );
}

function ReviewStage({ stage, answers }: { stage: SurveyStage; answers: Answers }) {
  return (
    <section className="azm-review-card" aria-label={copy.stageCopy[stage.id].short}>
      <div className="azm-review-title">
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
        {stage.fields.map((question) => (
          <div key={question}>
            <dt>{surveyText[question][0]}</dt>
            <dd>{[answers[question]].flat().filter(Boolean).join("، ") || copy.none}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function SurveyReview({ answers, revision }: { answers: Answers; revision: number }) {
  return (
    <div className="azm-survey">
      <header className="azm-survey-header">
        <p className="azm-survey-eyebrow">{copy.eyebrow}</p>
        <h1>{t.review}</h1>
        <p>{copy.reviewIntro}</p>
      </header>
      <SurveyProgress answers={answers} />
      <div className="azm-review-grid">
        {surveyStages.map((stage) => (
          <ReviewStage key={stage.id} stage={stage} answers={answers} />
        ))}
      </div>
      <form action={applyAnswers} className="azm-save-row azm-review-save">
        <input type="hidden" name="revision" value={revision} />
        <button className="mo-primary">{t.apply}</button>
      </form>
    </div>
  );
}
