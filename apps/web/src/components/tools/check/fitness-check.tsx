"use client";

import { useRef, useState } from "react";
import { TrialOutcomeView, type TrialOutcomeLabels } from "@/components/trial/trial-outcome";
import { isShownPass, usePassRequest } from "@/components/trial/use-pass-request";
import { buttonClass } from "@/components/ui/button-link";
import type { Locale } from "@/i18n/locales";
import { CheckGate, type Contact } from "./check-gate";
import {
  completeAnswers,
  QUESTION_ORDER,
  trialGoalOf,
  type AnswerKey,
  type Answers,
} from "./check-model";
import { CheckPlan } from "./check-plan";
import { CheckQuestion, type CheckText } from "./check-question";
import { CheckResultView, CheckShare } from "./check-result";
import styles from "./check.module.css";

interface FitnessCheckProps {
  readonly locale: Locale;
  readonly text: CheckText;
  readonly shareUrl: string;
  readonly plansHref: string;
  readonly whatsappBaseHref: string;
  readonly mobileInvalid: string;
  readonly outcome: TrialOutcomeLabels;
}

type FinishedProps = FitnessCheckProps & {
  readonly answers: Answers;
  readonly onAgain: () => void;
};

/** النتيجة، ثم المكافأة والرقم، ثم الخطة. الرقم يفتح الخطة ولو تعذّر الحفظ أو كانت للجوال تذكرة سابقة. */
function Finished(props: FinishedProps) {
  const { answers, text, locale } = props;
  const [contact, setContact] = useState<Contact>({ name: "", mobile: "" });
  const { outcome, pending, submit } = usePassRequest();
  const { obstacle, days, goal, slot } = answers;
  const shown = isShownPass(outcome) ? outcome : null;
  const send = (next: Contact) => {
    setContact(next);
    const check = { goal, days, obstacle };
    void submit({ ...next, goal: trialGoalOf(goal), slot, locale, check });
  };
  return (
    <>
      <CheckResultView text={text} answers={answers} />
      {shown === null ? (
        <CheckGate
          text={text.gate}
          mobileError={outcome === null ? null : props.mobileInvalid}
          pending={pending}
          onSubmit={send}
        />
      ) : (
        <div className={styles.unlocked}>
          <TrialOutcomeView
            locale={locale}
            visitor={{
              ...contact,
              goal: text.questions.goal.options[goal],
              slot: text.questions.slot.options[slot],
            }}
            outcome={shown}
            labels={props.outcome}
            whatsappBaseHref={props.whatsappBaseHref}
          />
          <a href={props.plansHref} className={buttonClass("outline")}>
            {text.gate.plans}
          </a>
        </div>
      )}
      <CheckPlan text={text} answers={answers} open={shown !== null} />
      <CheckShare text={text} answers={answers} shareUrl={props.shareUrl} onAgain={props.onAgain} />
    </>
  );
}

/**
 * «اختبر لياقتك في دقيقة» (القرار 195): سؤال واحد في الشاشة، ثم نتيجة مجانية كاملة، ثم الرقم مقابل الخطة
 * والتذكرة. الإجابات في المتصفح؛ لا يصل الخادم إلا الهدف وأيام التمرين والعائق والوقت مع الاسم والجوال.
 */
export function FitnessCheck(props: FitnessCheckProps) {
  const [answers, setAnswers] = useState<Partial<Answers>>({});
  const [step, setStep] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const complete = step >= QUESTION_ORDER.length ? completeAnswers(answers) : null;
  const answer = (value: AnswerKey) => {
    const key = QUESTION_ORDER[step];
    if (key !== undefined) {
      setAnswers({ ...answers, [key]: value });
      setStep(step + 1);
    }
  };
  const again = () => {
    setAnswers({});
    setStep(0);
    card.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div ref={card} className={styles.card} data-testid="fitness-check">
      {complete === null ? (
        <CheckQuestion
          text={props.text}
          step={Math.min(step, QUESTION_ORDER.length - 1)}
          answers={answers}
          onAnswer={answer}
          onBack={() => {
            setStep(Math.max(step - 1, 0));
          }}
        />
      ) : (
        <Finished {...props} answers={complete} onAgain={again} />
      )}
    </div>
  );
}
