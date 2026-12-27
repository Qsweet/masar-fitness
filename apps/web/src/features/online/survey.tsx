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
  SURVEY_PATH,
  surveyStageHref,
  surveyStages,
  type SurveyStage,
} from "./survey-flow";
import "./survey.css";

type FormAction = (form: FormData) => Promise<void>;

/** صاحب الاستبيان ومساره وإجراءا حفظه: المشترك، أو صاحب التجربة المجانية (القرار 184). الأسئلة والبوابة واحدة. */
export interface SurveyRoute {
  readonly base: string;
  readonly save: FormAction;
  readonly apply: FormAction;
}

interface SurveySubject {
  readonly id: string;
  readonly profile: unknown;
  readonly profileRevision: number;
  readonly content: unknown;
}

interface SurveyParams {
  readonly step: string | undefined;
  readonly fromReview: boolean;
}

export async function Survey(params: SurveyParams) {
  const { orderId: id, profile, profileRevision, offer } = await requireEnrollment();
  const subject = { id, profile, profileRevision, content: offer.content };
  const route = { base: SURVEY_PATH, save: saveSurveyStage, apply: applyAnswers };
  return <SurveyScreen {...params} subject={subject} route={route} />;
}

export function SurveyScreen({
  step,
  fromReview,
  subject,
  route,
}: SurveyParams & { readonly subject: SurveySubject; readonly route: SurveyRoute }) {
  const { answers, meta } = readMemberProfile(subject.id, subject.profile);
  const { femaleStage } = meta;
  const { base } = route;
  const resume = resumeSurveyStage(answers, femaleStage);
  const view = { answers, femaleStage, revision: subject.profileRevision, route };
  if (step === undefined) redirect(surveyStageHref(resume, false, base));
  if (step === "review") {
    if (resume !== undefined) redirect(surveyStageHref(resume, false, base));
    return <SurveyReview {...view} />;
  }

  const stage = resolveSurveyStage(step);
  if (!stage || !stageAllowed(stage, answers, femaleStage)) {
    redirect(surveyStageHref(resume, false, base));
  }
  if (step !== stage.id) redirect(surveyStageHref(stage, fromReview, base));
  return (
    <SurveyStagePage
      {...view}
      stage={stage}
      askConsent={!hasSurveyConsent(answers)}
      fromReview={fromReview && resume === undefined}
      food={getSurveyFoodCatalog(stage, subject.content, answers)}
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

interface SurveyView extends MemberAnswers {
  readonly revision: number;
  readonly route: SurveyRoute;
}

interface StagePageProps extends SurveyView {
  readonly stage: SurveyStage;
  readonly askConsent: boolean;
  readonly fromReview: boolean;
  readonly food: readonly FoodOption[];
}

function StageForm(props: StagePageProps) {
  const { stage, answers, femaleStage, revision, askConsent, fromReview, food, route } = props;
  const index = surveyStages.indexOf(stage);
  const previous = surveyStages[index - 1];
  const last = stage === surveyStages.at(-1);
  return (
    <MemberForm className="mo-form ys-survey-form" action={route.save}>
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
          <Link className="mo-link" href={surveyStageHref(undefined, false, route.base)}>
            {t.review}
          </Link>
        )}
        {!fromReview && previous && (
          <Link className="mo-link" href={surveyStageHref(previous, false, route.base)}>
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

function ReviewStage({
  stage,
  answers,
  femaleStage,
  base,
}: MemberAnswers & { stage: SurveyStage; base: string }) {
  return (
    <section className="ys-review-card" aria-label={copy.stageCopy[stage.id].short}>
      <div className="ys-review-title">
        <h2>{copy.stageCopy[stage.id].short}</h2>
        <Link
          className="mo-link"
          aria-label={`${copy.edit} ${copy.stageCopy[stage.id].short}`}
          href={surveyStageHref(stage, true, base)}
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

function SurveyReview({ answers, femaleStage, revision, route }: SurveyView) {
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
          <ReviewStage
            key={stage.id}
            stage={stage}
            answers={answers}
            femaleStage={femaleStage}
            base={route.base}
          />
        ))}
      </div>
      <MemberForm action={route.apply} className="ys-save-row ys-review-save">
        <input type="hidden" name="revision" value={revision} />
        <button className="mo-primary">{t.apply}</button>
      </MemberForm>
    </div>
  );
}
