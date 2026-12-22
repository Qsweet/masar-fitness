"use client";

import {
  evaluateRppgBuffer,
  finalizeRppgReadiness,
  validateRoiLighting,
  type RgbSample,
  type RppgFinalReport,
  type RppgLiveSnapshot,
} from "@masar/domain";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/ui/icon";
import { saveRppgScanAction } from "@/server/online/after-sales-actions";
import { openCameraStream } from "./form-scan-vision";
import styles from "./form-scan-cockpit.module.css";

const SAMPLE_INTERVAL_MS = 66;
const MAX_SAMPLE_GAP_MS = 250;
const TARGET_SAMPLES = 240;
const ROI_SIZE = 48;
const ROI_X_RATIO = 0.38;
const ROI_Y_RATIO = 0.22;
const ROI_W_RATIO = 0.24;
const ROI_H_RATIO = 0.16;
const RGBA_STEP = 4;
const PERCENT_MAX = 100;
const HIGH_SQI_THRESHOLD = 0.65;
const WAVE_W = 360;
const WAVE_H = 68;
const WAVE_MID = 34;
const WAVE_AMP = 24;

const INITIAL_LIVE: RppgLiveSnapshot = {
  samplesCount: 0,
  progressPct: 0,
  signalQuality: 0,
  bpm: null,
  statusAr: "اضغط «ابدأ فحص النبض والاستشفاء» وضع جبهتك داخل الإطار الذهبي لمدة 16 ثانية",
  waveform: [],
};

function readForeheadRgb(video: HTMLVideoElement, offscreen: HTMLCanvasElement): RgbSample | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw <= 0 || vh <= 0) return null;
  const ctx = offscreen.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(
    video,
    vw * ROI_X_RATIO,
    vh * ROI_Y_RATIO,
    vw * ROI_W_RATIO,
    vh * ROI_H_RATIO,
    0,
    0,
    ROI_SIZE,
    ROI_SIZE,
  );
  const data = ctx.getImageData(0, 0, ROI_SIZE, ROI_SIZE).data;
  let r = 0;
  let g = 0;
  let b = 0;
  const pixels = data.length / RGBA_STEP;
  for (let i = 0; i < data.length; i += RGBA_STEP) {
    r += data[i] ?? 0;
    g += data[i + 1] ?? 0;
    b += data[i + 2] ?? 0;
  }
  return { tMs: performance.now(), r: r / pixels, g: g / pixels, b: b / pixels };
}

function mapCameraErrorAr(err: unknown): string {
  if (err instanceof Error) {
    if (err.message === "CAMERA_UNSUPPORTED")
      return "المتصفح لا يدعم فتح الكاميرا على هذا الرابط (يتطلب HTTPS).";
    if (err.name === "NotAllowedError")
      return "تم رفض صلاحية الكاميرا — اسمح بالوصول من إعدادات المتصفح ثم أعد المحاولة.";
    if (err.name === "NotReadableError")
      return "الكاميرا مستخدمة حالياً في تطبيق آخر — أغلقه ثم أعد المحاولة.";
  }
  return "تعذّر فتح الكاميرا الأمامية — تأكد من توصيل الكاميرا ومنح الصلاحية.";
}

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

function RppgReportCard({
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

interface RppgRefs {
  stream: MediaStream | null;
  timer: number | null;
  samples: RgbSample[];
  lastRaw: RgbSample | null;
  runId: number;
}

function stopRppgRefs(rt: RppgRefs, video: HTMLVideoElement | null) {
  rt.runId += 1;
  if (rt.timer !== null) {
    window.clearInterval(rt.timer);
    rt.timer = null;
  }
  rt.stream?.getTracks().forEach((t) => {
    t.stop();
  });
  rt.stream = null;
  if (video) {
    video.pause();
    video.srcObject = null;
  }
}

function useRppgController(videoRef: RefObject<HTMLVideoElement | null>) {
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [live, setLive] = useState<RppgLiveSnapshot>(INITIAL_LIVE);
  const [report, setReport] = useState<RppgFinalReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const rtRef = useRef<RppgRefs>({
    stream: null,
    timer: null,
    samples: [],
    lastRaw: null,
    runId: 0,
  });

  const stopScan = () => {
    stopRppgRefs(rtRef.current, videoRef.current);
    setActive(false);
    setStarting(false);
  };

  useEffect(() => {
    const v = videoRef.current;
    const rt = rtRef.current;
    const onHidden = () => {
      if (document.hidden) stopRppgRefs(rt, v);
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      stopRppgRefs(rt, v);
    };
  }, [videoRef]);

  const startScan = async () => {
    if (starting) return;
    stopScan();
    setStarting(true);
    setErrorMsg(null);
    setReport(null);
    setLive(INITIAL_LIVE);
    const rt = rtRef.current;
    const myRun = rt.runId;
    rt.samples = [];
    rt.lastRaw = null;
    try {
      const stream = await openCameraStream({ facingMode: "user" });
      if (rt.runId !== myRun || !videoRef.current) {
        stream.getTracks().forEach((t) => {
          t.stop();
        });
        return;
      }
      rt.stream = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      if (rt.runId !== myRun) {
        stopRppgRefs(rt, videoRef.current);
        return;
      }
      setStarting(false);
      setActive(true);
      const offscreen = document.createElement("canvas");
      offscreen.width = ROI_SIZE;
      offscreen.height = ROI_SIZE;
      rt.timer = window.setInterval(() => {
        if (!videoRef.current) return;
        const sample = readForeheadRgb(videoRef.current, offscreen);
        if (!sample) return;
        const prevRaw = rt.lastRaw;
        rt.lastRaw = sample;
        const check = validateRoiLighting(sample, prevRaw);
        const lastAccepted = rt.samples[rt.samples.length - 1];
        const gapExceeded =
          lastAccepted !== undefined && sample.tMs - lastAccepted.tMs > MAX_SAMPLE_GAP_MS;
        if (!check.ok || gapExceeded) {
          rt.samples = [];
          setLive({
            ...INITIAL_LIVE,
            statusAr: check.ok ? "أعدنا ضبط القياس بعد التوقف — اثبت بهدوء..." : check.reasonAr,
          });
          return;
        }
        rt.samples.push(sample);
        setLive(evaluateRppgBuffer(rt.samples));
        if (rt.samples.length >= TARGET_SAMPLES) {
          const finalReport = finalizeRppgReadiness(rt.samples);
          stopScan();
          if (finalReport) {
            setReport(finalReport);
            void saveRppgScanAction({
              bpm: finalReport.bpm,
              hrvMs: finalReport.rmssdMs,
              readinessLabelAr: finalReport.bandLabelAr,
              capturedAtIso: new Date().toISOString(),
            });
          } else
            setErrorMsg(
              "لم تكن إشارة النبض واضحة بما يكفي — تأكد من إضاءة أمامية جيدة وثبات الجبهة داخل الإطار ثم أعد المحاولة.",
            );
        }
      }, SAMPLE_INTERVAL_MS);
    } catch (err) {
      setErrorMsg(mapCameraErrorAr(err));
      stopScan();
    }
  };

  return { active, starting, live, report, errorMsg, startScan, stopScan };
}

function RppgHeroCard() {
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

function RppgLiveSidebar({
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

export function RppgScanCockpit() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const c = useRppgController(videoRef);

  return (
    <div className={styles.shell}>
      <RppgHeroCard />
      {c.report ? (
        <RppgReportCard
          report={c.report}
          onRetake={() => {
            void c.startScan();
          }}
        />
      ) : (
        <div className={styles.stageGrid}>
          <div className={styles.viewportCard}>
            <div className={styles.stageFrame}>
              <video
                ref={videoRef}
                playsInline
                muted
                className={styles.video}
                data-mirrored="true"
              />
              {c.active && <div className={styles.rppgFaceOval} aria-hidden="true" />}
              {!c.active && (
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
              )}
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
          </div>
          <RppgLiveSidebar active={c.active} live={c.live} />
        </div>
      )}
    </div>
  );
}
