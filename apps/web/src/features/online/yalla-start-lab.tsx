"use client";

import type { OnlineGender } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/cx";
import { BioProfileRow, PrimaryControls, type LabStateProps } from "./yalla-start-lab-controls";
import { GUIDED_STEPS } from "./yalla-start-lab-data";
import {
  computeSimProjection,
  getGoalsForGender,
  getTwinImageForGender,
  type SimGoalView,
  type SimProjection,
} from "./yalla-start-lab-sim";
import { TransformationTimeline } from "./yalla-start-timeline";
import styles from "./yalla-start-lab.module.css";

const IMG_W = 768;
const IMG_H = 1024;
const FINAL_STAGE_INDEX = 3;

function KpiGrid({
  isF,
  goal,
  days,
  proj,
}: {
  readonly isF: boolean;
  readonly goal: SimGoalView;
  readonly days: number;
  readonly proj: SimProjection;
}) {
  return (
    <div className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>{isF ? "سعراتكِ اليومية" : "سعراتك اليومية"}</span>
        <strong className={styles.kpiValue} dir="ltr">{proj.calories.toLocaleString("en-US")} kcal</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>{isF ? "هدف البروتين لوزنكِ" : "هدف البروتين لوزنك"}</span>
        <strong className={styles.kpiValue}>{proj.proteinGrams} جم / يوم</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>مدة وتكرار التمرين</span>
        <strong className={styles.kpiValue}>{goal.sessionMinutes} دقيقة · {days} أيام</strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>هدف الماء اليومي</span>
        <strong className={styles.kpiValue}>{proj.waterLiters} لتر / يوم</strong>
      </div>
    </div>
  );
}

function ResultsPanel({
  gender,
  goal,
  weightKg,
  days,
  proj,
  activeStage,
  onStage,
  offerHref,
}: {
  readonly gender: OnlineGender;
  readonly goal: SimGoalView;
  readonly weightKg: number;
  readonly days: number;
  readonly proj: SimProjection;
  readonly activeStage: number;
  readonly onStage: (index: number) => void;
  readonly offerHref: string;
}) {
  const isF = gender === "female";
  return (
    <div className={styles.resultsCol}>
      <div className={styles.projectionBanner}>
        <strong className={styles.projectionTitle}>{proj.headline}</strong>
        <span className={styles.projectionBadge}>{proj.badge}</span>
      </div>
      <p className={styles.echoBanner}>{proj.echoMessage}</p>
      <KpiGrid isF={isF} goal={goal} days={days} proj={proj} />
      <TransformationTimeline proj={proj} weightKg={weightKg} activeStage={activeStage} onStage={onStage} />
      <div className={styles.mealTeaser}>
        <strong>{isF ? "مثال وجبة من خطتكِ:" : "مثال وجبة من خطتك:"}</strong>
        <span>{goal.mealSample}</span>
      </div>
      <Link className={styles.ctaBtn} href={offerHref}>
        {isF
          ? `ابدئي خطة ${goal.label} المخصّصة لوزن ${String(weightKg)} كجم الآن ←`
          : `ابدأ خطة ${goal.label} المخصّصة لوزن ${String(weightKg)} كجم الآن ←`}
      </Link>
    </div>
  );
}

function LabTwinCard({ gender, goal }: { readonly gender: OnlineGender; readonly goal: SimGoalView }) {
  const isF = gender === "female";
  return (
    <div className={styles.twinBox}>
      <div className={styles.twinTop}>
        <span>{isF ? "YALLA START · للنساء" : "YALLA START · للرجال"}</span>
        <span>{goal.label}</span>
      </div>
      <div className={styles.twinFrame}>
        <Image
          src={getTwinImageForGender(gender)}
          alt={isF ? "المجسّم التشريحي ثلاثي الأبعاد المخصّص للنساء" : "المجسّم التشريحي ثلاثي الأبعاد المخصّص للرجال"}
          width={IMG_W}
          height={IMG_H}
          sizes="(max-width: 780px) 240px, 380px"
          className={styles.twinImg}
        />
        <span className={styles.dot} style={{ top: goal.primaryDot.top, left: goal.primaryDot.left }} />
        <span className={cx(styles.dot, styles.dotSecondary)} style={{ top: goal.secondaryDot.top, left: goal.secondaryDot.left }} />
      </div>
      <p className={styles.twinFoot}>{goal.focusSummary}</p>
    </div>
  );
}

function LabHeader({ isF, onGender }: { readonly isF: boolean; readonly onGender: (g: OnlineGender) => void }) {
  return (
    <div className={styles.labHeadRow}>
      <div className={styles.labHead}>
        <span className={styles.kicker}>محاكي التحول الفوري — YALLA START LAB</span>
        <h2 id="lab-title" className={styles.heading}>
          {isF ? "خصّصي ملفكِ الحيوي — وشاهدي خطتكِ الحقيقية خلال ثوانٍ" : "خصّص ملفك الحيوي — وشاهد خطتك الحقيقية خلال ثوانٍ"}
        </h2>
        <p className={styles.subLead}>
          {isF
            ? "معادلات معايرة للنساء حسب الوزن والعمر ونمط اليوم والحالة قبل أن تدفعي ريالًا واحدًا."
            : "معادلات معايرة لوزنك وعمرك ونمط حركتك اليومي قبل أن تدفع ريالًا واحدًا."}
        </p>
      </div>
      <div className={styles.genderSwitch} role="group" aria-label="تبديل وضع الرجال والنساء">
        <button type="button" aria-pressed={!isF} className={cx(styles.genderBtn, !isF && styles.genderBtnActive)} onClick={() => { onGender("male"); }}>
          للرجال
        </button>
        <button type="button" aria-pressed={isF} className={cx(styles.genderBtn, isF && styles.genderBtnActive)} onClick={() => { onGender("female"); }}>
          للنساء
        </button>
      </div>
    </div>
  );
}

export function YallaStartLab(props: LabStateProps) {
  const [activeStage, setActiveStage] = useState<number>(FINAL_STAGE_INDEX);
  const isF = props.gender === "female";
  const goal = getGoalsForGender(props.gender)[props.goalId];
  const proj = computeSimProjection({
    gender: props.gender,
    femaleStage: props.femaleStage,
    ageBracket: props.ageBracket,
    dailyActivity: props.dailyActivity,
    goalId: props.goalId,
    weightKg: props.weightKg,
    days: props.days,
  });

  return (
    <section id="yalla-start-lab" className={styles.wrap} aria-labelledby="lab-title">
      <div className={styles.stepsStrip} aria-label="رحلتك داخل يلا ستارت في ثلاث خطوات">
        {GUIDED_STEPS.map((step) => (
          <div key={step.num} className={styles.stepCard}>
            <span className={styles.stepNum} dir="ltr">{step.num}</span>
            <div className={styles.stepCopy}>
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.labCard} data-gender={props.gender}>
        <LabHeader isF={isF} onGender={props.onGender} />
        <PrimaryControls {...props} />
        <BioProfileRow {...props} />
        <div className={styles.labBody}>
          <ResultsPanel
            gender={props.gender}
            goal={goal}
            weightKg={props.weightKg}
            days={props.days}
            proj={proj}
            activeStage={activeStage}
            onStage={setActiveStage}
            offerHref={props.offerHref}
          />
          <LabTwinCard gender={props.gender} goal={goal} />
        </div>
      </div>
    </section>
  );
}
