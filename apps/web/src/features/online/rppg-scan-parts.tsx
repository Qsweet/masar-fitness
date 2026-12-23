"use client";

import type { RppgFinalReport, RppgLiveSnapshot } from "@masar/domain";
import type { RefObject } from "react";
import { Icon } from "@/components/ui/icon";
import styles from "./form-scan-cockpit.module.css";
import type { RppgController } from "./use-rppg-controller";

const PERCENT_MAX = 100;
const HIGH_SQI_THRESHOLD = 0.65;
const WAVE_W = 360;
const WAVE_H = 68;
const WAVE_MID = 34;
const WAVE_AMP = 24;

function PulseWaveSvg({ points }: { readonly points: readonly number[] }) {
  if (points.length < 2) return null;
  const stepX = WAVE_W / Math.max(1, points.length - 1);
  const poly = points
    .map(
      (v, idx) =>
        `${String(Math.round(idx * stepX))},${String(Math.round(WAVE_MID - v * WAVE_AMP))}`,
    )
    .join(" ");
  return (
    <div className={styles.waveCard}>
      <div className={styles.waveHead}>
        <span>موجة النبض الحيوية (rPPG)</span>
        <span>100% محلي على جهازك</span>
      </div>
      <svg
        className={styles.waveSvg}
        viewBox={`0 0 ${String(WAVE_W)} ${String(WAVE_H)}`}
        preserveAspectRatio="none"
      >
        <polyline
          points={poly}
          fill="none"
          stroke="var(--yellow)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

function RppgKpiStrip({
  report,
  qualityLabel,
}: {
  readonly report: RppgFinalReport;
  readonly qualityLabel: string;
}) {
  return (
    <div className={styles.kpiStrip}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>نبض القلب</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.bpm} BPM
        </strong>
        <span className={styles.kpiMeta}>مستخرج بصرياً (POS)</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>تقلّب النبض (HRV)</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.rmssdMs} ms
        </strong>
        <span className={styles.kpiMeta}>مؤشر الاستشفاء العصبي</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>درجة الجاهزية اليوم</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.readinessScore}
          <small>/100</small>
        </strong>
        <span className={styles.kpiMeta}>{report.bandLabelAr}</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>جودة الإشارة</span>
        <strong className={styles.kpiValue} dir="ltr">
          {Math.round(report.signalQuality * PERCENT_MAX)}%
        </strong>
        <span className={styles.kpiMeta}>{qualityLabel}</span>
      </div>
    </div>
  );
}

export function RppgReportCard({
  report,
  onRetake,
}: {
  readonly report: RppgFinalReport;
  readonly onRetake: () => void;
}) {
  const qualityLabel =
    report.signalQuality >= HIGH_SQI_THRESHOLD
      ? "قراءة عالية الدقة ✓"
      : "قراءة مقبولة — إضاءة أفضل تعطي دقة أعلى";
  return (
    <section className={styles.reportShell} aria-label="تقرير النبض والاستشفاء">
      <div className={styles.reportHead}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>تقرير الجاهزية الحيوية · بدون ساعة ذكية</span>
          </span>
          <h2 className={styles.reportTitle}>{report.bandLabelAr}</h2>
        </div>
        <button type="button" className="mo-secondary" onClick={onRetake}>
          إعادة القياس
        </button>
      </div>
      <RppgKpiStrip report={report} qualityLabel={qualityLabel} />
      <div className={styles.summaryBanner}>
        <Icon name="spark" />
        <p className={styles.summaryText}>{report.recommendationAr}</p>
      </div>
      <PulseWaveSvg points={report.waveform} />
      <p className={styles.disclaimer}>
        ملاحظة مهنية: قياس النبض والاستشفاء عبر الكاميرا (rPPG) مؤشر استرشادي للياقة والاستشفاء فقط
        ويتم محلياً بالكامل على جهازك، ولا يُعد جهازاً طبياً أو بديلاً عن الفحص السريري.
      </p>
    </section>
  );
}

export function RppgHeroCard() {
  return (
    <section className={styles.heroCard} aria-label="فحص النبض والاستشفاء بالكاميرا">
      <div className={styles.heroTop}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>YALLA PULSE rPPG · بدون ساعة ذكية</span>
          </span>
          <h1 className={styles.title}>قياس النبض والاستشفاء العصبي بالكاميرا</h1>
          <p className={styles.subtitle}>
            تقنية رصد بصري حيوي تقرأ نبض قلبك (BPM) وتقلّب النبض (HRV) من الجبهة خلال 16 ثانية
            لتحديد جاهزية جسمك — بدون ساعة ذكية وبخصوصية 100% على جهازك.
          </p>
        </div>
        <span className={styles.privacyPill}>
          <span className={styles.privacyDot} aria-hidden="true" />
          <span>100% على جهازك · 0 فيديو يُرفع</span>
        </span>
      </div>
    </section>
  );
}

export function RppgLiveSidebar({
  active,
  live,
}: {
  readonly active: boolean;
  readonly live: RppgLiveSnapshot;
}) {
  return (
    <aside className={styles.telemetryCard} aria-label="قراءة النبض الحية">
      <div className={styles.telemetryHead}>
        <h2 className={styles.telemetryTitle}>القراءة الحيوية المباشرة</h2>
        <span className={styles.statusTag} data-live={active ? "true" : "false"}>
          {active ? "جارٍ الرصد" : "جاهز"}
        </span>
      </div>
      <div className={styles.liveBigRow}>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>النبض الحالي</span>
          <strong className={styles.liveStatValue} dir="ltr">
            {live.bpm !== null ? `${String(live.bpm)} BPM` : "—"}
          </strong>
        </div>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>جودة الإشارة</span>
          <strong className={styles.liveStatValue} dir="ltr">
            {Math.round(live.signalQuality * PERCENT_MAX)}%
          </strong>
        </div>
      </div>
      <PulseWaveSvg points={live.waveform} />
      <p className={styles.mutedNote}>
        لأعلى دقة: اجلس ثابتاً بإضاءة أمامية واضحة، ولا تتحدث أثناء الـ 16 ثانية.
      </p>
    </aside>
  );
}

function RppgEmptyStage() {
  return (
    <div className={styles.emptyStage}>
      <div className={styles.emptyInner}>
        <span className={styles.emptyIcon}>
          <Icon name="spark" />
        </span>
        <h2 className={styles.emptyTitle}>ضع جبهتك داخل الإطار بإضاءة أمامية واضحة</h2>
        <p className={styles.emptyText}>
          اثبت بهدوء وتنفّس طبيعياً لمدة 16 ثانية وسيقيس النظام نبضك وجاهزيتك تلقائياً.
        </p>
      </div>
    </div>
  );
}

function RppgToolbar({ c }: { readonly c: RppgController }) {
  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className={c.active ? "mo-secondary" : "mo-primary"}
        disabled={!c.active && c.starting}
        onClick={
          c.active
            ? c.stopScan
            : () => {
                void c.startScan();
              }
        }
      >
        {c.active
          ? "إيقاف الفحص"
          : c.starting
            ? "جارٍ فتح الكاميرا..."
            : "ابدأ فحص النبض والاستشفاء (16 ثانية)"}
      </button>
    </div>
  );
}

export function RppgViewport({
  videoRef,
  c,
}: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly c: RppgController;
}) {
  return (
    <div className={styles.viewportCard}>
      <div className={styles.stageFrame}>
        <video ref={videoRef} playsInline muted className={styles.video} data-mirrored="true" />
        {c.active && <div className={styles.rppgFaceOval} aria-hidden="true" />}
        {!c.active && <RppgEmptyStage />}
      </div>
      <div className={styles.cueBanner} aria-live="polite">
        <p className={styles.cueText}>{c.live.statusAr}</p>
        <span className={styles.phaseBadge} dir="ltr">
          {c.live.progressPct}%
        </span>
      </div>
      {c.errorMsg && (
        <p className={styles.errorBox} role="alert">
          {c.errorMsg}
        </p>
      )}
      <RppgToolbar c={c} />
    </div>
  );
}
