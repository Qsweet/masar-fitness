"use client";

import type { FormCheckStatus, FormScanReport } from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import styles from "./form-scan-cockpit.module.css";

const GAUGE_RADIUS = 28;
const FULL_CIRCLE = 2 * Math.PI;
const GAUGE_CIRCUMFERENCE = FULL_CIRCLE * GAUGE_RADIUS;
const SCORE_MAX = 100;
const WAVE_WIDTH = 480;
const WAVE_HEIGHT = 104;
const WAVE_PAD = 10;
const MIN_WAVE_POINTS = 2;

function statusLabel(status: FormCheckStatus): string {
  if (status === "pass") return "ممتاز";
  if (status === "warn") return "حدي";
  return "يحتاج تصحيح";
}

function RepScoreRing({
  repNumber,
  score,
}: {
  readonly repNumber: number;
  readonly score: number;
}) {
  const clamped = Math.max(0, Math.min(SCORE_MAX, score));
  const offset = GAUGE_CIRCUMFERENCE * (1 - clamped / SCORE_MAX);
  return (
    <div className={styles.repGauge}>
      <div className={styles.gaugeRingBox}>
        <svg className={styles.gaugeSvg} viewBox="0 0 72 72" aria-hidden="true">
          <circle className={styles.gaugeTrack} cx="36" cy="36" r={GAUGE_RADIUS} />
          <circle
            className={styles.gaugeFill}
            cx="36"
            cy="36"
            r={GAUGE_RADIUS}
            strokeDasharray={GAUGE_CIRCUMFERENCE}
            strokeDashoffset={offset}
          />
        </svg>
        <div className={styles.gaugeCenter} dir="ltr">
          <strong>{score}</strong>
        </div>
      </div>
      <span className={styles.gaugeLabel}>التكرار {repNumber}</span>
    </div>
  );
}

function WaveSparkline({ report }: { readonly report: FormScanReport }) {
  if (report.wave.length < MIN_WAVE_POINTS) return null;
  const maxT = Math.max(report.wave[report.wave.length - 1]?.tSec ?? 1, 1);
  const innerW = WAVE_WIDTH - WAVE_PAD * MIN_WAVE_POINTS;
  const innerH = WAVE_HEIGHT - WAVE_PAD * MIN_WAVE_POINTS;

  const points = report.wave
    .map((pt) => {
      const x = WAVE_PAD + (pt.tSec / maxT) * innerW;
      const y = WAVE_HEIGHT - WAVE_PAD - pt.heightNorm * innerH;
      return `${String(Math.round(x))},${String(Math.round(y))}`;
    })
    .join(" ");

  const baselineY = String(WAVE_HEIGHT - WAVE_PAD);
  const areaPoints = `${String(WAVE_PAD)},${baselineY} ${points} ${String(WAVE_WIDTH - WAVE_PAD)},${baselineY}`;

  return (
    <div className={styles.waveCard}>
      <div className={styles.waveHead}>
        <span>منحنى المسار الحركي والإيقاع ({report.durationSec} ث)</span>
        <span>{report.framesAnalyzed} إطاراً تم تحليلها</span>
      </div>
      <svg
        className={styles.waveSvg}
        viewBox={`0 0 ${String(WAVE_WIDTH)} ${String(WAVE_HEIGHT)}`}
        preserveAspectRatio="none"
        aria-label="منحنى الحركة خلال التمرين"
      >
        <defs>
          <linearGradient id="yallaWaveGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--yellow)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--yellow)" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill="url(#yallaWaveGrad)" />
        <polyline
          points={points}
          fill="none"
          stroke="var(--yellow)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ReportKpiStrip({ report }: { readonly report: FormScanReport }) {
  return (
    <div className={styles.kpiStrip}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>التكرارات المحللة</span>
        <strong className={styles.kpiValue}>{report.totalReps}</strong>
        <span className={styles.kpiMeta}>{report.framesAnalyzed} إطار فيديو</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>متوسط جودة الأداء</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.averageScore}
          <small>/100</small>
        </strong>
        <span className={styles.kpiMeta}>تقييم شامل للزوايا والإيقاع</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>متوسط سرعة الصعود</span>
        <strong className={styles.kpiValue}>{report.avgAscentSpeedMs} م/ث</strong>
        <span className={styles.kpiMeta}>تراجع السرعة القصوى: {report.peakSpeedDropPct}%</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>الملاحظات المرصودة</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.faultCount} + {report.warnCount}
        </strong>
        <span className={styles.kpiMeta}>
          {report.faultCount} خطأ · {report.warnCount} نقطة حدية
        </span>
      </div>
    </div>
  );
}

function RepBreakdownTable({ report }: { readonly report: FormScanReport }) {
  if (report.reps.length === 0) return null;
  return (
    <div className={styles.tableCard}>
      <h3 className={styles.blockTitle}>ماذا أظهر كل تكرار</h3>
      <div className={styles.tableScroll}>
        <table className={styles.matrixTable}>
          <thead>
            <tr>
              <th>المعيار</th>
              {report.reps.map((rep) => (
                <th key={rep.repNumber}>التكرار {rep.repNumber}</th>
              ))}
              <th>المستهدف</th>
            </tr>
          </thead>
          <tbody>
            {report.reps[0]?.checks.map((baseCheck, checkIdx) => (
              <tr key={baseCheck.key}>
                <td className={styles.metricNameCell}>{baseCheck.labelAr}</td>
                {report.reps.map((rep) => {
                  const item = rep.checks[checkIdx];
                  if (!item) return <td key={rep.repNumber}>—</td>;
                  return (
                    <td key={rep.repNumber}>
                      <span className={styles.statusCell} data-status={item.status}>
                        <i className={styles.statusDot} aria-hidden="true" />
                        <span>{item.valueAr}</span>
                      </span>
                    </td>
                  );
                })}
                <td className={styles.standardCell}>
                  {baseCheck.standardAr} · {statusLabel(baseCheck.status)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StrengthsAndTips({ report }: { readonly report: FormScanReport }) {
  return (
    <div className={styles.twoColReport}>
      <div className={styles.tableCard}>
        <h3 className={styles.blockTitle}>ما الذي يعمل بشكل جيد</h3>
        {report.strengths.length > 0 ? (
          <ul className={styles.strengthList}>
            {report.strengths.map((st) => (
              <li key={st.labelAr} className={styles.strengthItem}>
                <div>
                  <strong className={styles.strengthName}>{st.labelAr}</strong>
                  <span className={styles.strengthStd}>المعيار: {st.standardAr}</span>
                </div>
                <span className={styles.strengthVal}>{st.resultAr}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.mutedNote}>
            استمر بالتصوير بزاوية واضحة لتظهر نقاط القوة الثابتة عبر التكرارات.
          </p>
        )}
      </div>

      <div className={styles.tableCard}>
        <h3 className={styles.blockTitle}>الجلسة القادمة: 3 نقاط للتحسين</h3>
        <ol className={styles.tipsList}>
          {report.nextSessionTips.map((tip, idx) => (
            <li key={tip} className={styles.tipItem}>
              <span className={styles.tipIndex}>{idx + 1}</span>
              <p className={styles.tipText}>{tip}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function FormScanReportView({
  report,
  onReset,
}: {
  readonly report: FormScanReport;
  readonly onReset: () => void;
}) {
  return (
    <section className={styles.reportShell} aria-label="تقرير تحليل تقنية التمرين">
      <div className={styles.reportHead}>
        <div>
          <span className={styles.eyebrow}>
            تقرير الذكاء الاصطناعي البيوميكانيكي · 33 نقطة مفصلية
          </span>
          <h2 className={styles.reportTitle}>تحليل تقنية التمرين: {report.exerciseNameAr}</h2>
        </div>
        <button type="button" className="mo-secondary" onClick={onReset}>
          تحليل جولة جديدة
        </button>
      </div>

      <ReportKpiStrip report={report} />

      <div className={styles.summaryBanner}>
        <Icon name="spark" />
        <p className={styles.summaryText}>{report.summaryAr}</p>
      </div>

      {report.reps.length > 0 && (
        <div className={styles.ringsRow}>
          {report.reps.map((rep) => (
            <RepScoreRing key={rep.repNumber} repNumber={rep.repNumber} score={rep.score} />
          ))}
        </div>
      )}

      <WaveSparkline report={report} />
      <RepBreakdownTable report={report} />
      <StrengthsAndTips report={report} />

      <p className={styles.disclaimer}>
        تنبيه مهني: تحليل الذكاء الاصطناعي أداة مساعدة لتحسين جودة الحركة والإيقاع ويتم محلياً
        بالكامل على جهازك دون رفع أي فيديو، ولا يُعد بديلاً عن التقييم الطبي أو المدرب المختص.
      </p>
    </section>
  );
}
