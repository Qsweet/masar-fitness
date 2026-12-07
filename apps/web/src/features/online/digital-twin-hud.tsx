import Image from "next/image";
import type { AthleteRank, DigitalTwinMetrics, LoadBand, RecoveryBand } from "@masar/domain";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { DigitalTwinSnapshot } from "@/server/online/twin";
import { ReadinessDrawer } from "./readiness-drawer";
import styles from "./digital-twin-hud.module.css";

const RING_RADIUS = 44;
const RING_SIZE = 104;
const RING_CENTER = 52;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;
const ARC_LENGTH = 220;
const MAX_LOAD = 1000;
const FULL_PERCENT = 100;
const SEGMENT_COUNT = 5;
const SEGMENT_INDICES = Array.from({ length: SEGMENT_COUNT }, (_, idx) => idx + 1);

const LOAD_LABELS: Record<LoadBand, string> = {
  low: "منخفض",
  optimal: "مثالي",
  high: "مرتفع",
};

const RECOVERY_LABELS: Record<RecoveryBand, string> = {
  ready: "جاهز بقوة",
  good: "جيد للتمرين",
  caution: "استشفاء أولاً",
};

function TelemetryColumn({
  metrics,
  todaySetsCount,
  hasTodayCheckIn,
}: {
  readonly metrics: DigitalTwinMetrics;
  readonly todaySetsCount: number;
  readonly hasTodayCheckIn: boolean;
}) {
  const rows: readonly { icon: IconName; label: string; val: string; gold?: boolean }[] = [
    { icon: "flame", label: "حمل التمرين الحالي", val: `${String(metrics.acuteLoad)} نقطة` },
    { icon: "dumbbell", label: "جولات اليوم", val: `${String(todaySetsCount)} جولة`, gold: true },
    { icon: "chart", label: "أثر التدريب", val: `${String(metrics.trainingImpact)} / 5` },
    { icon: "spark", label: "مؤشر الجاهزية", val: hasTodayCheckIn ? `${String(metrics.recoveryScore)}%` : "بانتظار الفحص", gold: true },
    { icon: "clock", label: "ساعات النوم", val: hasTodayCheckIn ? `${String(metrics.sleepHours)} س` : "—" },
  ];
  return (
    <div className={styles.telemetryCol} aria-label="المؤشرات الحيوية">
      {rows.map((row) => (
        <div key={row.label} className={styles.telemetryItem}>
          <span className={cx(styles.iconOrb, row.gold && styles.iconOrbGold)}>
            <Icon name={row.icon} />
          </span>
          <div className={styles.telemetryText}>
            <span className={styles.telemetryLabel}>{row.label}</span>
            <strong className={styles.telemetryVal} dir="ltr">
              {row.val}
            </strong>
          </div>
        </div>
      ))}
    </div>
  );
}

const RANK_BADGES: Record<AthleteRank, string> = {
  starter: "مبتدئ يلا ستارت",
  fighter: "مقاتل مثابر",
  champion: "بطل مسار",
  elite: "نخبة الأبطال",
};

function resolveTwinImage(sessionKey?: string, customUrl?: string): string {
  if (customUrl !== undefined) return customUrl;
  if (sessionKey === "foundations") return "/online/azm-digital-twin.jpg";
  if (sessionKey === "balance") return "/online/azm-squat-twin.jpg";
  return "/online/azm-digital-twin.jpg";
}

function TwinStage({
  todaySetsCount,
  recoveryBand,
  rank,
  sessionKey,
  sessionTitle,
  imageUrl,
}: {
  readonly todaySetsCount: number;
  readonly recoveryBand: RecoveryBand;
  readonly rank: AthleteRank;
  readonly sessionKey?: string | undefined;
  readonly sessionTitle?: string | undefined;
  readonly imageUrl?: string | undefined;
}) {
  const src = resolveTwinImage(sessionKey, imageUrl);
  return (
    <div
      className={cx(
        styles.stage,
        recoveryBand === "ready" && styles.stageReady,
        recoveryBand === "caution" && styles.stageCaution,
      )}
    >
      <Image
        src={src}
        alt=""
        width={1200}
        height={800}
        sizes="(min-width: 64rem) 44vw, 100vw"
        className={styles.stageImg}
      />
      <div className={styles.stageOverlay} aria-hidden="true" />
      <div className={styles.splitBeam} aria-hidden="true" />
      <div className={styles.scanBar} aria-hidden="true" />
      <div className={styles.stageTopLabels} dir="ltr">
        <span className={styles.stageTag}>الرياضي الحقيقي</span>
        <span className={cx(styles.stageTag, styles.stageTagGold)}>
          التوأم الرقمي · {RANK_BADGES[rank]}
        </span>
      </div>
      <div className={styles.stageFooter}>
        <span className={styles.livePill}>
          <span className={styles.liveDot} aria-hidden="true" />
          <span>تحديث فوري · {todaySetsCount} جولات اليوم</span>
        </span>
        {sessionTitle !== undefined && <span className={styles.focusTag}>{sessionTitle}</span>}
      </div>
    </div>
  );
}

function WorkloadHudPanel({ metrics }: { readonly metrics: DigitalTwinMetrics }) {
  const ratio = Math.max(0, Math.min(1, metrics.acuteLoad / MAX_LOAD));
  const arcOffset = ARC_LENGTH * (1 - ratio);
  return (
    <div className={styles.panel}>
      <p className={styles.panelTitle}>الحمل التدريبي — WORKLOAD</p>
      <div className={styles.arcWrap}>
        <svg className={styles.arcSvg} viewBox="0 0 180 100" aria-hidden="true">
          <defs>
            <linearGradient id="azmLoadGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22c55e" />
              <stop offset="52%" stopColor="#f5c518" />
              <stop offset="100%" stopColor="#ef4444" />
            </linearGradient>
          </defs>
          <path className={styles.arcTrack} d="M 20 88 A 70 70 0 0 1 160 88" />
          <path
            className={styles.arcFill}
            d="M 20 88 A 70 70 0 0 1 160 88"
            strokeDasharray={ARC_LENGTH}
            strokeDashoffset={arcOffset}
          />
        </svg>
        <div className={styles.arcValue}>
          <strong className={styles.bigNum}>{metrics.acuteLoad}</strong>
          <span className={styles.bandGold}>{LOAD_LABELS[metrics.acuteBand]}</span>
        </div>
      </div>
      <div className={styles.statList}>
        <div className={styles.statRow}>
          <span className={styles.statLabel}>حمل 7 أيام</span>
          <span className={styles.statVal}>{metrics.sevenDayLoad}</span>
        </div>
        <div className={styles.statRow}>
          <span className={styles.statLabel}>أثر التمرين</span>
          <span className={styles.statVal}>{metrics.trainingImpact} / 5</span>
        </div>
      </div>
    </div>
  );
}

function RecoveryStats({
  metrics,
  hasTodayCheckIn,
}: {
  readonly metrics: DigitalTwinMetrics;
  readonly hasTodayCheckIn: boolean;
}) {
  return (
    <div className={styles.statList}>
      <div className={styles.statRow}>
        <span className={styles.statLabel}>حالة التعافي اليومي</span>
        <span className={styles.bandGreen}>
          {hasTodayCheckIn ? RECOVERY_LABELS[metrics.recoveryBand] : "سجّل نومك صباحًا"}
        </span>
      </div>
      <progress
        className={styles.recoveryBar}
        max={FULL_PERCENT}
        value={hasTodayCheckIn ? metrics.recoveryScore : 0}
        aria-label="نسبة التعافي اليومي"
      />
      <div className={styles.statRow}>
        <span className={styles.statLabel}>جاهزية العضلات</span>
        <span className={styles.statVal}>
          {hasTodayCheckIn ? `${String(metrics.muscleSegments)} / 5` : "—"}
        </span>
      </div>
      <div className={styles.segments} aria-hidden="true">
        {SEGMENT_INDICES.map((index) => (
          <span
            key={index}
            className={cx(
              styles.seg,
              hasTodayCheckIn && index <= metrics.muscleSegments && styles.segOn,
            )}
          />
        ))}
      </div>
    </div>
  );
}

function RecoveryHudPanel({
  metrics,
  hasTodayCheckIn,
}: {
  readonly metrics: DigitalTwinMetrics;
  readonly hasTodayCheckIn: boolean;
}) {
  const effectiveScore = hasTodayCheckIn ? metrics.recoveryScore : 0;
  const ratio = Math.max(0, Math.min(1, effectiveScore / FULL_PERCENT));
  const ringOffset = RING_CIRC * (1 - ratio);
  return (
    <div className={styles.panel}>
      <p className={styles.panelTitle}>التعافي والاستشفاء — RECOVERY</p>
      <div className={styles.ringWrap}>
        <svg className={styles.ring} viewBox={`0 0 ${String(RING_SIZE)} ${String(RING_SIZE)}`} aria-hidden="true">
          <circle className={styles.ringTrack} cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} />
          <circle className={styles.ringGreen} cx={RING_CENTER} cy={RING_CENTER} r={RING_RADIUS} strokeDasharray={RING_CIRC} strokeDashoffset={ringOffset} />
        </svg>
        <div className={styles.ringCenter}>
          <strong className={styles.bigNum}>
            {hasTodayCheckIn ? `${String(metrics.recoveryScore)}%` : "—"}
          </strong>
          <span className={styles.bandGreen}>
            {hasTodayCheckIn ? RECOVERY_LABELS[metrics.recoveryBand] : "بانتظار فحص اليوم"}
          </span>
        </div>
      </div>
      <RecoveryStats metrics={metrics} hasTodayCheckIn={hasTodayCheckIn} />
    </div>
  );
}

/**
 * قمرة القيادة السينمائية للتوأم الرقمي (AZM Digital Twin Cockpit):
 * عرض ثلاثي الأعمدة (مؤشرات حيوية + مسرح التوأم الهولوغرامي النابض + لوحتا الحمل والتعافي).
 */
export function DigitalTwinHud({
  snapshot,
  rank = "starter",
  activeSessionKey,
  activeSessionTitle,
  activeSessionImageUrl,
}: {
  readonly snapshot: DigitalTwinSnapshot;
  readonly rank?: AthleteRank;
  readonly activeSessionKey?: string | undefined;
  readonly activeSessionTitle?: string | undefined;
  readonly activeSessionImageUrl?: string | undefined;
}) {
  return (
    <section className={styles.hud} aria-labelledby="digital-twin-title">
      <header className={styles.header}>
        <span className={styles.eyebrow}>
          <Icon name="spark" />
          YALLA START DIGITAL TWIN — توأمك الرقمي الحي
        </span>
        <h2 id="digital-twin-title" className={styles.title}>
          الحمل التدريبي <span className={styles.titleAccent}>والتعافي اليوم</span>
        </h2>
      </header>

      <div className={styles.cockpit}>
        <TelemetryColumn
          metrics={snapshot.metrics}
          todaySetsCount={snapshot.todaySetsCount}
          hasTodayCheckIn={snapshot.hasTodayCheckIn}
        />
        <TwinStage
          todaySetsCount={snapshot.todaySetsCount}
          recoveryBand={snapshot.metrics.recoveryBand}
          rank={rank}
          sessionKey={activeSessionKey}
          sessionTitle={activeSessionTitle}
          imageUrl={activeSessionImageUrl}
        />
        <div className={styles.hudCol}>
          <WorkloadHudPanel metrics={snapshot.metrics} />
          <RecoveryHudPanel
            metrics={snapshot.metrics}
            hasTodayCheckIn={snapshot.hasTodayCheckIn}
          />
        </div>
      </div>

      <ReadinessDrawer hasToday={snapshot.hasTodayCheckIn} />

      <p className={styles.shield}>
        <Icon name="shield" />
        <span>
          قرارات مدعومة بالبيانات للتدريب فقط وليست نصيحة طبية — استشر مختصًا مؤهلًا عند أي عارض
          صحي.
        </span>
      </p>
    </section>
  );
}
