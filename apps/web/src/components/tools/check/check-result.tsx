"use client";

import { useEffect, useRef } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { WhatsappMark } from "@/components/ui/whatsapp-mark";
import { fill } from "@/i18n/fill";
import styles from "./check.module.css";
import { computeCheck, PART_MAX, SCORE_PARTS, type Answers, type CheckResult } from "./check-model";
import type { CheckText } from "./check-question";

const PERCENT = 100;

function Parts({ text, result }: { readonly text: CheckText; readonly result: CheckResult }) {
  return (
    <ul className={styles.parts}>
      {SCORE_PARTS.map((part) => (
        <li key={part}>
          <span>{text.result.parts[part]}</span>
          <span className={styles.partValue} dir="ltr">
            {result.points[part]}/{PART_MAX[part]}
          </span>
          <span className={styles.bar} aria-hidden="true">
            <span
              style={{ inlineSize: `${String((result.points[part] / PART_MAX[part]) * PERCENT)}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

interface CheckResultProps {
  readonly text: CheckText;
  readonly answers: Answers;
}

/** النتيجة المجانية كاملة قبل أي طلب للرقم: النوع والدرجة وأجزاؤها وأسرع مكسب. */
export function CheckResultView({ text, answers }: CheckResultProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const result = computeCheck(answers);
  const type = text.types[answers.obstacle];
  return (
    <div className={styles.result} data-testid="check-result">
      <div className={styles.reveal}>
        <p className={styles.kicker}>{text.result.typeLabel}</p>
        <h2 ref={heading} tabIndex={-1} className={styles.type}>
          {type.name}
        </h2>
        <dl className={styles.traits}>
          {(["strength", "trap", "fix"] as const).map((trait) => (
            <div key={trait}>
              <dt>{text.result[trait]}</dt>
              <dd>{type[trait]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className={styles.score}>
        <p className={styles.kicker}>{text.result.scoreLabel}</p>
        <p className={styles.scoreValue}>
          <strong>{result.score}</strong> <span>{text.result.bands[result.band]}</span>
        </p>
        <Parts text={text} result={result} />
        <p className={styles.gain}>
          <strong>{text.result.gainTitle}</strong> {text.result.gains[result.gain]}
        </p>
        <p className={styles.note}>{text.result.note}</p>
      </div>
    </div>
  );
}

interface CheckShareProps extends CheckResultProps {
  /** رابط الاختبار الكامل. */
  readonly shareUrl: string;
  readonly onAgain: () => void;
}

/** آخر الصفحة لا بجانب النتيجة: المشاركة تُخرج الزائر إلى واتساب، فتأتي بعد خطته. */
export function CheckShare({ text, answers, shareUrl, onAgain }: CheckShareProps) {
  const share = fill(text.result.shareText, {
    type: text.types[answers.obstacle].name,
    score: String(computeCheck(answers).score),
    url: shareUrl,
  });
  return (
    <div className={styles.actions}>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(share)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass("whatsapp")}
      >
        <WhatsappMark />
        {text.result.share}
      </a>
      <button type="button" className={buttonClass("outline")} onClick={onAgain}>
        {text.result.again}
      </button>
    </div>
  );
}
