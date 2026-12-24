"use client";

import {
  FORM_SCAN_EXERCISES,
  type FemaleStage,
  type FormExerciseSpec,
  type FormRepAnalysis,
  type FormScanExerciseId,
  type LiveFormTelemetry,
} from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import styles from "./form-scan-cockpit.module.css";

export type ScanSourceMode = "camera" | "upload";

function ExerciseSelectorGrid({
  exerciseId,
  femaleStage,
  onSelectExercise,
}: {
  readonly exerciseId: FormScanExerciseId;
  readonly femaleStage: FemaleStage;
  readonly onSelectExercise: (id: FormScanExerciseId) => void;
}) {
  return (
    <div className={styles.selectorGroup}>
      <span className={styles.groupLabel}>1. اختر التمرين المراد تحليله:</span>
      <div className={styles.exerciseGrid}>
        {FORM_SCAN_EXERCISES.map((ex) => (
          <button
            key={ex.id}
            type="button"
            className={styles.exercisePill}
            data-active={exerciseId === ex.id ? "true" : "false"}
            onClick={() => {
              onSelectExercise(ex.id);
            }}
          >
            <strong className={styles.exerciseName}>{ex.nameAr}</strong>
            <span className={styles.exerciseMeta}>{ex.primaryMetricAr}</span>
            {femaleStage === "pregnant" && !ex.pregnantSafe && (
              <span className={styles.cautionTag}>استشر طبيبك في وضع الحمل</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function SourceModeBar({
  mode,
  cameraAngleAr,
  onSelectMode,
}: {
  readonly mode: ScanSourceMode;
  readonly cameraAngleAr: string;
  readonly onSelectMode: (next: ScanSourceMode) => void;
}) {
  return (
    <div className={styles.modeRow}>
      <div className={styles.modeTabs} role="tablist" aria-label="مصدر الفيديو">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "camera"}
          className={styles.modeTab}
          data-active={mode === "camera" ? "true" : "false"}
          onClick={() => {
            onSelectMode("camera");
          }}
        >
          <span>كاميرا مباشرة (جوال / لابتوب / USB)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "upload"}
          className={styles.modeTab}
          data-active={mode === "upload" ? "true" : "false"}
          onClick={() => {
            onSelectMode("upload");
          }}
        >
          <span>تحليل فيديو مسجل (10–30 ثانية)</span>
        </button>
      </div>
      <p className={styles.cameraHint}>{cameraAngleAr}</p>
    </div>
  );
}

export function FormScanHero(props: {
  readonly compact: boolean;
  readonly exerciseId: FormScanExerciseId;
  readonly activeExercise: FormExerciseSpec;
  readonly femaleStage: FemaleStage;
  readonly mode: ScanSourceMode;
  readonly onSelectExercise: (id: FormScanExerciseId) => void;
  readonly onSelectMode: (next: ScanSourceMode) => void;
}) {
  return (
    <section className={styles.heroCard} aria-label="محلل الأداء البيوميكانيكي بالذكاء الاصطناعي">
      <div className={cx("mo-section-banner", styles.heroTop)}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>تحليل الحركة · 33 نقطة</span>
          </span>
          <h1 className={styles.title}>
            {props.compact ? "محلل تقنية التمرين بالكاميرا الذكية" : "المحلل الذكي للتمرين"}
          </h1>
          <p className={styles.subtitle}>
            تحليل بيوميكانيكي حي لـ 33 نقطة مفصلية، قياس سرعة كل تكرار وتراجع الإرهاق، وتقرير فوري
            للزوايا — يعمل بكاميرا الجوال أو اللابتوب أو أي كاميرا USB متصلة.
          </p>
        </div>
        <span className={styles.privacyPill}>
          <span className={styles.privacyDot} aria-hidden="true" />
          <span>خصوصية 100% على جهازك — لا يُرفع الفيديو أبداً</span>
        </span>
      </div>
      <ExerciseSelectorGrid
        exerciseId={props.exerciseId}
        femaleStage={props.femaleStage}
        onSelectExercise={props.onSelectExercise}
      />
      <SourceModeBar
        mode={props.mode}
        cameraAngleAr={props.activeExercise.cameraAngleAr}
        onSelectMode={props.onSelectMode}
      />
    </section>
  );
}

function CompletedRepChips({ reps }: { readonly reps: readonly FormRepAnalysis[] }) {
  if (reps.length === 0) return null;
  return (
    <div className={styles.selectorGroup}>
      <span className={styles.groupLabel}>نتائج التكرارات المرصودة:</span>
      <div className={styles.repChips}>
        {reps.map((rep) => (
          <span key={rep.repNumber} className={styles.repChip}>
            <span>تكرار {rep.repNumber}:</span>
            <strong dir="ltr">{rep.score}/100</strong>
            <span>({rep.peakSpeedMs} م/ث)</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function LiveMetricsRow({
  primaryMetricAr,
  telemetry,
}: {
  readonly primaryMetricAr: string;
  readonly telemetry: LiveFormTelemetry;
}) {
  const depthSub =
    telemetry.primaryAngleDeg !== null ? `${String(telemetry.primaryAngleDeg)}°` : "—";
  const torsoSub = telemetry.torsoLeanDeg !== null ? `${String(telemetry.torsoLeanDeg)}°` : "—";
  const symSub = telemetry.symmetryTiltDeg !== null ? `${String(telemetry.symmetryTiltDeg)}°` : "—";
  return (
    <div className={styles.liveMetricsGrid}>
      <div className={styles.miniMetric}>
        <span className={styles.miniMetricLabel}>تقييم النزول ({primaryMetricAr})</span>
        <strong className={styles.miniMetricValue}>{telemetry.depthStatusAr}</strong>
        <span className={styles.miniMetricLabel} dir="ltr">
          {depthSub}
        </span>
      </div>
      <div className={styles.miniMetric}>
        <span className={styles.miniMetricLabel}>استقامة الظهر</span>
        <strong className={styles.miniMetricValue}>{telemetry.postureStatusAr}</strong>
        <span className={styles.miniMetricLabel} dir="ltr">
          {torsoSub}
        </span>
      </div>
      <div className={styles.miniMetric}>
        <span className={styles.miniMetricLabel}>توازن الكتفين</span>
        <strong className={styles.miniMetricValue}>
          {telemetry.symmetryTiltDeg !== null ? "مرصود ✓" : "خارج الكادر"}
        </strong>
        <span className={styles.miniMetricLabel} dir="ltr">
          {symSub}
        </span>
      </div>
    </div>
  );
}

export function TelemetryHud({
  activeExercise,
  isRunning,
  telemetry,
  completedReps,
}: {
  readonly activeExercise: FormExerciseSpec;
  readonly isRunning: boolean;
  readonly telemetry: LiveFormTelemetry;
  readonly completedReps: readonly FormRepAnalysis[];
}) {
  const statusText = !isRunning
    ? "وضع الاستعداد"
    : telemetry.bodyDetected
      ? "جسمك مرصود ✓"
      : "بانتظار الجسم";

  return (
    <aside className={styles.telemetryCard} aria-label="القياسات البيوميكانيكية الفورية">
      <div className={styles.telemetryHead}>
        <h2 className={styles.telemetryTitle}>القياسات الحية · {activeExercise.nameAr}</h2>
        <span className={styles.statusTag} data-live={isRunning ? "true" : "false"}>
          {statusText}
        </span>
      </div>
      <div className={styles.liveBigRow}>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>التكرارات المكتملة</span>
          <strong className={styles.liveStatValue}>{telemetry.repsCompleted}</strong>
        </div>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>سرعة الأداء اللحظية</span>
          <strong className={styles.liveStatValue}>{telemetry.instantSpeedMs} م/ث</strong>
        </div>
      </div>
      <LiveMetricsRow primaryMetricAr={activeExercise.primaryMetricAr} telemetry={telemetry} />
      <CompletedRepChips reps={completedReps} />
      <p className={styles.mutedNote}>
        المعيار المستهدف لـ {activeExercise.nameAr}: عمق{" "}
        {activeExercise.invertedDirection ? "≥" : "≤"} {activeExercise.idealDepthDeg}° · ميل جذع ≤{" "}
        {activeExercise.maxTorsoLeanDeg}° · تحكم نزول ≥ {activeExercise.minControlledDescentSec} ث.
      </p>
    </aside>
  );
}
