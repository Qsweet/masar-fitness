"use client";

import {
  computeFitnessAssessment,
  type FitnessAssessmentResult,
  type FitnessGoal,
} from "@masar/domain";
import Image from "next/image";
import { useState, type SyntheticEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { GENERATED_MEDIA } from "@/config/generated-media";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import styles from "./fitness-assessment.module.css";

const DEFAULT_AGE = 30;
const DEFAULT_WEIGHT_KG = 80;
const DEFAULT_HEIGHT_CM = 175;
const DEFAULT_GOAL: FitnessGoal = "weight_loss";

const MIN_AGE = 18;
const MAX_AGE = 90;
const MIN_WEIGHT = 30;
const MAX_WEIGHT = 250;
const MIN_HEIGHT = 120;
const MAX_HEIGHT = 230;

const RING_RADIUS = 28;
const RING_VIEWBOX_SIZE = 68;
const RING_CENTER = 34;
const FULL_CIRCLE_PERCENT = 100;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** مكان القيمة قبل أن يحسب الزائر: شرطة بلا رقم، فلا تُعرض نتيجة لم يطلبها أحد. */
const EMPTY_VALUE = "—";

const GOAL_KEYS: readonly FitnessGoal[] = ["weight_loss", "muscle_gain", "rehab", "fitness"];

type AiCopy = Dictionary["fitnessAi"];

function toPositiveNumber(raw: string, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function RingGauge({ percent }: { readonly percent: number }) {
  const offset = RING_CIRCUMFERENCE * (1 - percent / FULL_CIRCLE_PERCENT);
  return (
    <svg
      className={styles.ring}
      viewBox={`0 0 ${String(RING_VIEWBOX_SIZE)} ${String(RING_VIEWBOX_SIZE)}`}
      aria-hidden="true"
    >
      <circle className={styles.ringTrack} cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} />
      <circle
        className={styles.ringFill}
        cx={RING_CENTER}
        cy={RING_CENTER}
        r={RING_RADIUS}
        strokeDasharray={RING_CIRCUMFERENCE}
        strokeDashoffset={offset}
      />
    </svg>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        className={styles.input}
      />
    </label>
  );
}

interface AssessmentFormProps {
  readonly copy: AiCopy;
  readonly plansHref: string;
  readonly age: string;
  readonly weight: string;
  readonly height: string;
  readonly goal: FitnessGoal;
  readonly onAgeChange: (value: string) => void;
  readonly onWeightChange: (value: string) => void;
  readonly onHeightChange: (value: string) => void;
  readonly onGoalChange: (value: FitnessGoal) => void;
  readonly onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
}

function AssessmentForm(props: AssessmentFormProps) {
  const { copy, plansHref } = props;
  return (
    <form className={styles.form} onSubmit={props.onSubmit}>
      <div className={styles.fields}>
        <NumberField
          label={copy.age}
          value={props.age}
          min={MIN_AGE}
          max={MAX_AGE}
          onChange={props.onAgeChange}
        />
        <NumberField
          label={copy.weight}
          value={props.weight}
          min={MIN_WEIGHT}
          max={MAX_WEIGHT}
          onChange={props.onWeightChange}
        />
        <NumberField
          label={copy.height}
          value={props.height}
          min={MIN_HEIGHT}
          max={MAX_HEIGHT}
          onChange={props.onHeightChange}
        />
        <label className={styles.field}>
          <span className={styles.label}>{copy.goal}</span>
          <select
            value={props.goal}
            onChange={(e) => {
              props.onGoalChange(e.target.value as FitnessGoal);
            }}
            className={styles.input}
          >
            {GOAL_KEYS.map((key) => (
              <option key={key} value={key}>
                {copy.goals[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={styles.actions}>
        <button type="submit" className={buttonClass("primary")}>
          {copy.calculate}
          <Icon name="arrow" />
        </button>
        <a href={plansHref} className={buttonClass("outline")}>
          {copy.choosePlan}
        </a>
      </div>
      <p className={styles.disclaimer}>{copy.disclaimer}</p>
    </form>
  );
}

/**
 * لوحة النتيجة: قبل ضغط «احسب» تُرسم بالتخطيط نفسه وقيمها شرطات والحلقة فارغة (`result` غائب)، فلا
 * يرى الزائر نتيجة محسوبة من قيم لم يدخلها، ولا يتحرك التخطيط حين تظهر نتيجته.
 */
export function AssessmentVisual({
  copy,
  result,
}: {
  readonly copy: AiCopy;
  readonly result: FitnessAssessmentResult | null;
}) {
  return (
    <div
      className={styles.visual}
      aria-live="polite"
      aria-atomic="true"
      data-result={result === null ? "empty" : "ready"}
    >
      <div className={styles.metrics}>
        <div className={styles.gauge}>
          <RingGauge percent={result?.fitnessIndex ?? 0} />
          <div className={styles.metric}>
            <span className={styles.metricLabel}>{copy.fitnessIndexLabel}</span>
            <strong className={cx(styles.metricValue, styles.metricAccent)}>
              {result === null ? EMPTY_VALUE : `${String(result.fitnessIndex)}%`}
            </strong>
          </div>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{copy.bmiLabel}</span>
          <strong className={styles.metricValue}>{result?.bmi ?? EMPTY_VALUE}</strong>
        </div>
        <div className={styles.metric}>
          <span className={styles.metricLabel}>{copy.levelLabel}</span>
          <strong className={styles.metricValue}>
            {result === null ? EMPTY_VALUE : copy.levels[result.level]}
          </strong>
        </div>
      </div>
      <div className={styles.scanWrap}>
        <Image
          src={GENERATED_MEDIA.aiBodyScan}
          alt=""
          fill
          sizes="180px"
          className={styles.scanImage}
          placeholder={softPlaceholder(GENERATED_MEDIA.aiBodyScan)}
        />
      </div>
    </div>
  );
}

/**
 * التقييم الرياضي الذكي (MASAR FIT AI): حساب إرشادي فوري في المتصفح دون تخزين أي بيانات صحية.
 * يستلم نصوصه وحدها: القاموس كاملًا لا يدخل حمولة الصفحة.
 */
export function FitnessAssessment({
  copy,
  plansHref,
}: {
  readonly copy: AiCopy;
  /** صفحة الاشتراكات بلغة الزائر. */
  readonly plansHref: string;
}) {
  const [age, setAge] = useState(String(DEFAULT_AGE));
  const [weight, setWeight] = useState(String(DEFAULT_WEIGHT_KG));
  const [height, setHeight] = useState(String(DEFAULT_HEIGHT_CM));
  const [goal, setGoal] = useState<FitnessGoal>(DEFAULT_GOAL);
  const [result, setResult] = useState<FitnessAssessmentResult | null>(null);

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(
      computeFitnessAssessment({
        age: toPositiveNumber(age, DEFAULT_AGE),
        weightKg: toPositiveNumber(weight, DEFAULT_WEIGHT_KG),
        heightCm: toPositiveNumber(height, DEFAULT_HEIGHT_CM),
        goal,
      }),
    );
  }

  return (
    <section
      id="masar-fit-ai"
      className={cx("section", styles.section)}
      aria-labelledby="fitness-ai-title"
    >
      <div className="container">
        <div className={styles.card}>
          <div className={styles.content}>
            <span className={styles.eyebrow}>
              <Icon name="spark" />
              {copy.eyebrow}
            </span>
            <h1 id="fitness-ai-title" className={styles.title}>
              {copy.title}
            </h1>
            <p className={styles.lead}>{copy.lead}</p>
            <AssessmentForm
              copy={copy}
              plansHref={plansHref}
              age={age}
              weight={weight}
              height={height}
              goal={goal}
              onAgeChange={setAge}
              onWeightChange={setWeight}
              onHeightChange={setHeight}
              onGoalChange={setGoal}
              onSubmit={handleSubmit}
            />
          </div>
          <AssessmentVisual copy={copy} result={result} />
        </div>
      </div>
    </section>
  );
}
