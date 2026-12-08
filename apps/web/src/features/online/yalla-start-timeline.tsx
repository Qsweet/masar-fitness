"use client";

import { cx } from "@/lib/cx";
import type { SimCheckpoint, SimProjection } from "./yalla-start-lab-sim";
import styles from "./yalla-start-timeline.module.css";

const GRID_TOP_Y = 22;
const GRID_MID_Y = 46;
const GRID_LOW_Y = 70;
const GRID_Y_LINES = [GRID_TOP_Y, GRID_MID_Y, GRID_LOW_Y] as const;
const CHART_BOTTOM_Y = 92;
const ACTIVE_RADIUS = 6.5;
const INACTIVE_RADIUS = 4.5;
const HALO_RADIUS = 13;
const HIT_RADIUS = 18;

function TelemetryMeter({
  label,
  pct,
  tone,
}: {
  readonly label: string;
  readonly pct: number;
  readonly tone: "gold" | "cyan" | "green";
}) {
  return (
    <div className={styles.meter}>
      <div className={styles.meterHead}>
        <span>{label}</span>
        <strong dir="ltr">{pct}%</strong>
      </div>
      <div className={styles.meterTrack} aria-hidden="true">
        <span
          className={cx(
            styles.meterFill,
            tone === "cyan" && styles.fillCyan,
            tone === "green" && styles.fillGreen,
          )}
          style={{ width: `${String(pct)}%` }}
        />
      </div>
    </div>
  );
}

function TimelineSvg({
  proj,
  active,
  onStage,
}: {
  readonly proj: SimProjection;
  readonly active: SimCheckpoint;
  readonly onStage: (index: number) => void;
}) {
  return (
    <div className={styles.svgWrap}>
      <svg viewBox="0 0 364 98" className={styles.svg} aria-hidden="true">
        <defs>
          <linearGradient id="ysAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--mo-accent)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--mo-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {GRID_Y_LINES.map((gy) => (
          <line key={gy} x1="16" y1={gy} x2="348" y2={gy} className={styles.gridLine} />
        ))}
        <line x1={active.x} y1="10" x2={active.x} y2={CHART_BOTTOM_Y} className={styles.crosshair} />
        <path d={proj.areaD} fill="url(#ysAreaGrad)" />
        <path d={proj.pathD} className={styles.curveLine} />
        {proj.checkpoints.map((cp) => {
          const isSelected = cp.index === active.index;
          return (
            <g key={cp.day} className={styles.nodeGroup} onClick={() => { onStage(cp.index); }}>
              <circle cx={cp.x} cy={cp.y} r={HIT_RADIUS} fill="transparent" />
              {isSelected && <circle cx={cp.x} cy={cp.y} r={HALO_RADIUS} className={styles.nodeHalo} />}
              <circle
                cx={cp.x}
                cy={cp.y}
                r={isSelected ? ACTIVE_RADIUS : INACTIVE_RADIUS}
                className={isSelected ? styles.nodeActive : styles.nodeIdle}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function RealitySnapshot({ active }: { readonly active: SimCheckpoint }) {
  return (
    <div className={styles.realityCard} role="tabpanel" aria-live="polite">
      <div className={styles.realityTop}>
        <div className={styles.realityTitleGroup}>
          <span className={styles.dayPill}>اليوم {active.day}</span>
          <strong className={styles.stageTitle}>{active.stageTitle}</strong>
        </div>
        <div className={styles.metricReadout}>
          <strong className={styles.metricBig}>{active.metricText}</strong>
          <span className={styles.deltaBadge}>{active.deltaText}</span>
        </div>
      </div>
      <p className={styles.realFeel}>{active.realFeel}</p>
      <div className={styles.metersGrid}>
        <TelemetryMeter label="الطاقة اليومية" pct={active.energyPct} tone="gold" />
        <TelemetryMeter label="جودة التعافي والنوم" pct={active.recoveryPct} tone="cyan" />
        <TelemetryMeter label="تأقلم العضلات والأداء" pct={active.musclePct} tone="green" />
      </div>
    </div>
  );
}

/**
 * قمرة محاكاة التحوّل الواقعي خلال 42 يومًا:
 * تتيح للزائر النقر على أي محطة (اليوم 1 ← الأسبوع 2 ← الأسبوع 4 ← اليوم 42)
 * لمعاينة وزنه/أدائه الحقيقي وما سيشعر به فعليًا في جسمه ونومه وطاقته.
 */
export function TransformationTimeline({
  proj,
  weightKg,
  activeStage,
  onStage,
}: {
  readonly proj: SimProjection;
  readonly weightKg: number;
  readonly activeStage: number;
  readonly onStage: (index: number) => void;
}) {
  const active = proj.checkpoints[activeStage] ?? proj.checkpoints[proj.checkpoints.length - 1];
  if (!active) return null;

  return (
    <div className={styles.cockpit}>
      <div className={styles.head}>
        <div>
          <strong className={styles.title}>خارطة تحوّلك الحية خلال 42 يومًا</strong>
          <span className={styles.hint}>اضغط على أي أسبوع لمعاينة واقع جسمك وطاقتك</span>
        </div>
        <span className={styles.weightChip}>مرجع القياس: {weightKg} كجم</span>
      </div>
      <div className={styles.stageTabs} role="tablist" aria-label="محطات التحوّل">
        {proj.checkpoints.map((cp) => {
          const selected = cp.index === active.index;
          return (
            <button
              key={cp.day}
              type="button"
              role="tab"
              aria-selected={selected}
              className={cx(styles.stageTab, selected && styles.stageTabActive)}
              onClick={() => { onStage(cp.index); }}
            >
              <span className={styles.tabDay}>{cp.shortLabel}</span>
              <strong className={styles.tabMetric}>{cp.metricText}</strong>
            </button>
          );
        })}
      </div>
      <TimelineSvg proj={proj} active={active} onStage={onStage} />
      <RealitySnapshot active={active} />
    </div>
  );
}
