"use client";

import { useEffect, useRef } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import styles from "./check.module.css";
import { QUESTIONS, QUESTION_ORDER, type AnswerKey, type Answers } from "./check-model";
import { CheckTrack } from "./check-track";

export type CheckText = Dictionary["fitnessCheck"];

interface CheckQuestionProps {
  readonly text: CheckText;
  readonly step: number;
  readonly answers: Partial<Answers>;
  readonly onAnswer: (answer: AnswerKey) => void;
  readonly onBack: () => void;
}

/** الرد على الإجابة السابقة؛ سؤال الوقت آخر سؤال فلا رد بعده. */
function replyTo(text: CheckText, step: number, answers: Partial<Answers>): string | null {
  const previous = QUESTION_ORDER[step - 1];
  const answer = previous === undefined ? undefined : answers[previous];
  const replies: Readonly<Record<string, string>> = text.replies;
  return answer === undefined ? null : (replies[answer] ?? null);
}

/** سؤال واحد في الشاشة: لمسة تجيب وتنقل. التركيز ينتقل إلى السؤال الجديد فيقرؤه قارئ الشاشة. */
export function CheckQuestion({ text, step, answers, onAnswer, onBack }: CheckQuestionProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: true });
  }, [step]);
  const key = QUESTION_ORDER[step] ?? QUESTION_ORDER[0];
  const question = text.questions[key];
  const labels: Readonly<Record<string, string>> = question.options;
  const reply = replyTo(text, step, answers);
  return (
    <div className={styles.question} data-question={key}>
      <CheckTrack done={step} total={QUESTION_ORDER.length} />
      <p className={styles.progress}>
        {fill(text.progress, {
          step: String(step + 1),
          total: String(QUESTION_ORDER.length),
        })}
      </p>
      <p className={styles.reply}>{reply}</p>
      <h2 ref={heading} tabIndex={-1} className={styles.ask}>
        {question.ask}
      </h2>
      <ul className={styles.options}>
        {QUESTIONS[key].map((option) => (
          <li key={`${key}-${option}`}>
            <button
              type="button"
              className={styles.option}
              aria-pressed={answers[key] === option}
              onClick={() => {
                onAnswer(option);
              }}
            >
              {labels[option]}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={styles.back} hidden={step === 0} onClick={onBack}>
        {text.back}
      </button>
    </div>
  );
}
