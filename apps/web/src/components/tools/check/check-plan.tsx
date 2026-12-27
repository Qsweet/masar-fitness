"use client";

import { fill } from "@/i18n/fill";
import styles from "./check.module.css";
import { weeklySessions, type Answers } from "./check-model";
import type { CheckText } from "./check-question";

interface CheckPlanProps {
  readonly text: CheckText;
  readonly answers: Answers;
  readonly open: boolean;
}

/** الأسبوع الأول ظاهر دائمًا، وبقية الأسابيع بعناوينها وعدد حصصها حتى يفتحها الزائر. */
export function CheckPlan({ text, answers, open }: CheckPlanProps) {
  const { plan } = text;
  const lines = plan.lines[answers.goal];
  return (
    <section className={styles.plan} aria-labelledby="check-plan-title" data-open={open}>
      <h2 id="check-plan-title" className={styles.planTitle}>
        {plan.title}
      </h2>
      <ol className={styles.weeks}>
        {weeklySessions(answers.days).map((sessions, index) => {
          const shown = open || index === 0;
          return (
            <li key={plan.themes[index]} data-shown={shown}>
              <p className={styles.week}>
                <span>{fill(plan.week, { week: String(index + 1) })}</span>
                <span>{plan.sessions[sessions]}</span>
              </p>
              <h3>{plan.themes[index]}</h3>
              {shown ? <p>{lines[index]}</p> : null}
            </li>
          );
        })}
      </ol>
      <p className={styles.note}>{plan.safety}</p>
    </section>
  );
}
