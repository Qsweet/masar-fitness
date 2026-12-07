"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/cx";
import { GUIDED_STEPS, type LabGoalId } from "./yalla-start-lab-data";
import {
  computeSimProjection,
  DAY_CHOICES,
  DEFAULT_DAYS,
  DEFAULT_WEIGHT_KG,
  MAX_WEIGHT_KG,
  MIN_WEIGHT_KG,
  SIM_GOAL_IDS,
  SIM_GOAL_MAP,
  type SimGoal,
  type SimProjection,
} from "./yalla-start-lab-sim";
import styles from "./yalla-start-lab.module.css";

const IMG_W = 768;
const IMG_H = 1024;

function SimulatorControls({
  goalId,
  weightKg,
  days,
  onGoal,
  onWeight,
  onDays,
}: {
  readonly goalId: LabGoalId;
  readonly weightKg: number;
  readonly days: number;
  readonly onGoal: (id: LabGoalId) => void;
  readonly onWeight: (kg: number) => void;
  readonly onDays: (d: number) => void;
}) {
  return (
    <div className={styles.controlsBar}>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>1. اختر هدفك الأساسي</span>
        <div className={styles.pillRow} role="tablist" aria-label="اختر هدفك">
          {SIM_GOAL_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === goalId}
              className={cx(styles.pill, id === goalId && styles.pillActive)}
              onClick={() => { onGoal(id); }}
            >
              {SIM_GOAL_MAP[id].label}
            </button>
          ))}
        </div>
      </div>
      <label className={styles.controlGroup}>
        <span className={styles.controlLabel}>
          <span>2. وزنك الحالي</span>
          <strong className={styles.weightVal} dir="ltr">{weightKg} kg</strong>
        </span>
        <input type="range" min={MIN_WEIGHT_KG} max={MAX_WEIGHT_KG} value={weightKg} onChange={(e) => { onWeight(Number(e.target.value)); }} className={styles.slider} />
      </label>
      <div className={styles.controlGroup}>
        <span className={styles.controlLabel}>3. أيامك بالأسبوع</span>
        <div className={styles.pillRow}>
          {DAY_CHOICES.map((d) => (
            <button key={d} type="button" className={cx(styles.pill, days === d && styles.pillActive)} onClick={() => { onDays(d); }}>
              {d} أيام
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProjectionChart({ proj, weightKg }: { readonly proj: SimProjection; readonly weightKg: number }) {
  return (
    <div className={styles.chartCard}>
      <div className={styles.chartHead}>
        <span>منحنى التحول المخصّص خلال 42 يومًا</span>
        <span>بناءً على وزن {weightKg} كجم</span>
      </div>
      <svg viewBox="0 0 360 90" className={styles.chartSvg} aria-hidden="true">
        <defs>
          <linearGradient id="yallaSimGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5c518" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#f5c518" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={proj.areaD} fill="url(#yallaSimGrad)" />
        <path d={proj.pathD} fill="none" stroke="#f5c518" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
      <div className={styles.chartMilestones}>
        <span>{proj.startLabel}</span>
        <span>{proj.midLabel}</span>
        <span>{proj.endLabel}</span>
      </div>
    </div>
  );
}

function ResultsPanel({
  goal,
  weightKg,
  days,
  proj,
  offerHref,
}: {
  readonly goal: SimGoal;
  readonly weightKg: number;
  readonly days: number;
  readonly proj: SimProjection;
  readonly offerHref: string;
}) {
  return (
    <div className={styles.resultsCol}>
      <div className={styles.projectionBanner}>
        <strong className={styles.projectionTitle}>{proj.headline}</strong>
        <span className={styles.projectionBadge}>{proj.badge}</span>
      </div>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>سعراتك اليومية المستهدفة</span>
          <strong className={styles.kpiValue} dir="ltr">{proj.calories.toLocaleString("en-US")} kcal</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>هدف البروتين لوزنك</span>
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
      <ProjectionChart proj={proj} weightKg={weightKg} />
      <div className={styles.mealTeaser}>
        <strong>مثال وجبة من خطتك:</strong>
        <span>{goal.mealSample}</span>
      </div>
      <Link className={styles.ctaBtn} href={offerHref}>
        ابدأ خطة {goal.label} المخصّصة لوزن {weightKg} كجم الآن ←
      </Link>
    </div>
  );
}

function LabTwinCard({ goal }: { readonly goal: SimGoal }) {
  return (
    <div className={styles.twinBox}>
      <div className={styles.twinTop}>
        <span>YALLA START 3D BIO-SCAN</span>
        <span>{goal.label}</span>
      </div>
      <div className={styles.twinFrame}>
        <Image
          src="/online/twin-front.jpg"
          alt="المجسّم التشريحي ثلاثي الأبعاد لخطة يلا ستارت"
          width={IMG_W}
          height={IMG_H}
          sizes="260px"
          className={styles.twinImg}
        />
        <span className={styles.dot} style={{ top: goal.primaryDot.top, left: goal.primaryDot.left }} />
        <span
          className={cx(styles.dot, styles.dotSecondary)}
          style={{ top: goal.secondaryDot.top, left: goal.secondaryDot.left }}
        />
      </div>
      <p className={styles.twinFoot}>{goal.focusSummary}</p>
    </div>
  );
}

/**
 * محاكي التحول التفاعلي قبل الاشتراك (Yalla Start Lab):
 * يدخل الزائر وزنه وهدفه وأيامه ليرى فورًا خطته المخصّصة (السعرات، البروتين، منحنى 42 يومًا، والمجسّم التشريحي).
 */
export function YallaStartLab({ offerHref }: { readonly offerHref: string }) {
  const [goalId, setGoalId] = useState<LabGoalId>("fat_loss");
  const [weightKg, setWeightKg] = useState(DEFAULT_WEIGHT_KG);
  const [days, setDays] = useState<number>(DEFAULT_DAYS);
  const goal = SIM_GOAL_MAP[goalId];
  const proj = computeSimProjection(goal, weightKg, days);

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
      <div className={styles.labCard}>
        <div className={styles.labHead}>
          <span className={styles.kicker}>محاكي التحول الفوري — YALLA START LAB</span>
          <h2 id="lab-title" className={styles.heading}>
            حرّك وزنك واختر هدفك — وشاهد خطتك المخصّصة خلال ثوانٍ
          </h2>
          <p className={styles.subLead}>
            أرقام حقيقية محسوبة لوزنك وهدفك قبل أن تدفع ريالًا واحدًا.
          </p>
        </div>
        <SimulatorControls
          goalId={goalId}
          weightKg={weightKg}
          days={days}
          onGoal={setGoalId}
          onWeight={setWeightKg}
          onDays={setDays}
        />
        <div className={styles.labBody}>
          <ResultsPanel goal={goal} weightKg={weightKg} days={days} proj={proj} offerHref={offerHref} />
          <LabTwinCard goal={goal} />
        </div>
      </div>
    </section>
  );
}
