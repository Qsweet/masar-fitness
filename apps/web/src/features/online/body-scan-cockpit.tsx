"use client";

import type {
  BodyAssessmentReport,
  BodyScanView,
  FemaleStage,
  FramingCheckResult,
  OnlineGender,
} from "@masar/domain";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/ui/icon";
import { BodyScanReportView } from "./body-scan-report";
import {
  commitCurrentBodyView,
  createBodyScanRuntime,
  disposeBodyScanRuntime,
  startBodyScanCamera,
  stopBodyScanRuntime,
  type BodyScanRuntime,
} from "./body-scan-runner";
import { createArabicVoiceDirector, loadSavedBodyAssessment } from "./body-scan-voice";
import type { VideoInputDevice } from "./form-scan-vision";
import styles from "./form-scan-cockpit.module.css";

const INITIAL_FRAMING: FramingCheckResult = {
  ready: false,
  code: "no_body",
  cueAr: "اضغط «ابدأ تقييم الجسم بالصوت الذكي» وسيرشدك النظام خطوة بخطوة",
  voiceAr: "",
};

function BodyScanStepsStrip({
  view,
  hasReport,
}: {
  readonly view: BodyScanView;
  readonly hasReport: boolean;
}) {
  return (
    <div className={styles.stepsStrip} aria-label="خطوات التقييم الأول">
      <span
        className={styles.stepPill}
        data-state={hasReport || view === "side" ? "done" : "active"}
      >
        1. اللقطة الأمامية (الكتفان والحوض)
      </span>
      <span
        className={styles.stepPill}
        data-state={hasReport ? "done" : view === "side" ? "active" : "idle"}
      >
        2. اللقطة الجانبية 90° (الظهر والرقبة)
      </span>
      <span className={styles.stepPill} data-state={hasReport ? "active" : "idle"}>
        3. تقرير التناسق والأولويات العضلية
      </span>
    </div>
  );
}

function BodyScanSideGuide({
  view,
  framing,
  countdown,
  voiceOn,
  cameraActive,
  onToggleVoice,
}: {
  readonly view: BodyScanView;
  readonly framing: FramingCheckResult;
  readonly countdown: number | null;
  readonly voiceOn: boolean;
  readonly cameraActive: boolean;
  readonly onToggleVoice: () => void;
}) {
  return (
    <aside className={styles.telemetryCard} aria-label="الموجّه الصوتي للتقييم">
      <div className={styles.telemetryHead}>
        <h2 className={styles.telemetryTitle}>
          {view === "front" ? "الخطوة 1: التقييم الأمامي" : "الخطوة 2: التقييم الجانبي (90°)"}
        </h2>
        <span className={styles.statusTag} data-live={framing.ready ? "true" : "false"}>
          {framing.ready ? "الوضعية مثالية ✓" : cameraActive ? "جارٍ ضبط الكادر" : "بانتظار البدء"}
        </span>
      </div>
      <div className={styles.liveBigRow}>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>التقاط تلقائي</span>
          <strong className={styles.liveStatValue}>
            {countdown !== null ? `${String(countdown)} ث` : framing.ready ? "اثبت..." : "تلقائي"}
          </strong>
        </div>
        <div className={styles.liveBigStat}>
          <span className={styles.liveStatLabel}>الموجّه الصوتي</span>
          <strong className={styles.liveStatValue}>{voiceOn ? "مفعّل" : "مكتوم"}</strong>
        </div>
      </div>
      <button type="button" className="mo-secondary" onClick={onToggleVoice}>
        {voiceOn ? "كتم التوجيه الصوتي" : "تفعيل التوجيه الصوتي العربي"}
      </button>
      <p className={styles.mutedNote}>
        يرشدك النظام صوتياً (ابتعد، اقترب، لليمين، لليسار، استدر جانباً) ثم يلتقط اللقطتين تلقائياً
        دون الحاجة للمس الشاشة — ويبقى الفيديو على جهازك 100%.
      </p>
    </aside>
  );
}

function BodyScanToolbar(props: {
  readonly cameraActive: boolean;
  readonly loading: boolean;
  readonly view: BodyScanView;
  readonly facingMode: "user" | "environment";
  readonly devices: readonly VideoInputDevice[];
  readonly selectedDeviceId: string;
  readonly onStart: () => void;
  readonly onCapture: () => void;
  readonly onStop: () => void;
  readonly onSwitchFacing: () => void;
  readonly onSelectDevice: (id: string) => void;
}) {
  return (
    <div className={styles.toolbar}>
      {!props.cameraActive ? (
        <button
          type="button"
          className="mo-primary"
          disabled={props.loading}
          onClick={props.onStart}
        >
          {props.loading ? "جارٍ التهيئة..." : "ابدأ تقييم الجسم بالصوت الذكي"}
        </button>
      ) : (
        <>
          <button type="button" className="mo-primary" onClick={props.onCapture}>
            {props.view === "front" ? "التقاط الأمامية الآن" : "التقاط الجانبية وإصدار التقرير"}
          </button>
          <button type="button" className="mo-secondary" onClick={props.onStop}>
            إيقاف
          </button>
        </>
      )}
      <button type="button" className="mo-secondary" onClick={props.onSwitchFacing}>
        {props.facingMode === "user" ? "الكاميرا الخلفية" : "الكاميرا الأمامية"}
      </button>
      {props.devices.length > 1 && (
        <select
          aria-label="اختيار الكاميرا المتصلة"
          className={styles.deviceSelect}
          value={props.selectedDeviceId}
          onChange={(e) => {
            props.onSelectDevice(e.target.value);
          }}
        >
          {props.devices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function formatScanError(err: unknown): { isVision: boolean; message: string } {
  const isVision = err instanceof Error && err.message === "VISION_ENGINE_LOAD_FAILED";
  return {
    isVision,
    message: isVision
      ? "الكاميرا متصلة، لكن تعذّر تحميل محرك الـ 33 نقطة — تأكد من اتصال الإنترنت."
      : "تعذّر فتح الكاميرا — تأكد من منح صلاحية الكاميرا في المتصفح.",
  };
}

function BodyScanHeroCard({
  view,
  hasReport,
}: {
  readonly view: BodyScanView;
  readonly hasReport: boolean;
}) {
  return (
    <section className={styles.heroCard} aria-label="الجلسة الأولى: تقييم الجسم والشكل والعضلات">
      <div className={styles.heroTop}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>الجلسة الأولى · تقييم الجسم والقوام بالصوت الذكي</span>
          </span>
          <h1 className={styles.title}>تقييم الجسم والشكل والتناسق العضلي</h1>
          <p className={styles.subtitle}>
            قبل بدء التمارين، نأخذ خط الأساس لقوامك وتناسق عضلاتك بالكاميرا مع توجيه صوتي حي (يمين،
            يسار، ابتعد، اقترب) لتحديد أولوياتك التدريبية بدقة.
          </p>
        </div>
        <span className={styles.privacyPill}>
          <span className={styles.privacyDot} aria-hidden="true" />
          <span>100% على جهازك · 0 صور محفوظة</span>
        </span>
      </div>
      <BodyScanStepsStrip view={view} hasReport={hasReport} />
    </section>
  );
}

function useBodyScanController(params: {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  gender: OnlineGender;
  femaleStage: FemaleStage;
  accentRgb: string;
}) {
  const [cameraActive, setCameraActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<BodyScanView>("front");
  const [voiceOn, setVoiceOn] = useState(true);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("user");
  const [devices, setDevices] = useState<VideoInputDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [framing, setFraming] = useState<FramingCheckResult>(INITIAL_FRAMING);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<BodyAssessmentReport | null>(() =>
    loadSavedBodyAssessment(),
  );
  const rtRef = useRef<BodyScanRuntime | null>(null);
  const voiceOnRef = useRef(true);

  useEffect(() => {
    voiceOnRef.current = voiceOn;
  }, [voiceOn]);
  useEffect(() => {
    const v = params.videoRef.current;
    return () => {
      if (rtRef.current) disposeBodyScanRuntime(rtRef.current, v);
    };
  }, [params.videoRef]);

  const getRt = () => {
    rtRef.current ??= createBodyScanRuntime();
    return rtRef.current;
  };
  const cb = {
    onFraming: (next: FramingCheckResult, cd: number | null) => {
      setFraming(next);
      setCountdown(cd);
    },
    onViewChange: (nextView: BodyScanView) => {
      setView(nextView);
      setCountdown(null);
    },
    onComplete: (rep: BodyAssessmentReport) => {
      setCameraActive(false);
      setReport(rep);
      setCountdown(null);
    },
  };
  const start = async (overrideDev?: string, overrideFacing?: "user" | "environment") => {
    const video = params.videoRef.current;
    const canvas = params.canvasRef.current;
    if (!video || !canvas) return;
    const targetFacing = overrideFacing ?? facingMode;
    setErrorMsg(null);
    setReport(null);
    stopBodyScanRuntime(getRt(), video);
    try {
      await startBodyScanCamera({
        rt: getRt(),
        video,
        canvas,
        deviceId: overrideDev ?? (selectedDeviceId || undefined),
        facingMode: targetFacing,
        mirrored: targetFacing === "user",
        accentRgb: params.accentRgb,
        gender: params.gender,
        femaleStage: params.femaleStage,
        isVoiceOn: () => voiceOnRef.current,
        setLoading,
        onDevices: (list, id) => {
          setDevices(list);
          if (id) setSelectedDeviceId(id);
        },
        onActive: () => {
          setCameraActive(true);
        },
        cb,
      });
    } catch (err) {
      const info = formatScanError(err);
      setErrorMsg(info.message);
      if (!info.isVision) {
        stopBodyScanRuntime(getRt(), video);
        setCameraActive(false);
      }
    }
  };
  return {
    cameraActive,
    loading,
    view,
    voiceOn,
    setVoiceOn,
    facingMode,
    setFacingMode,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    framing,
    countdown,
    errorMsg,
    report,
    setReport,
    start,
    stop: () => {
      stopBodyScanRuntime(getRt(), params.videoRef.current);
      setCameraActive(false);
    },
    captureNow: () => {
      commitCurrentBodyView(
        getRt(),
        params.videoRef.current,
        params.gender,
        params.femaleStage,
        cb,
      );
    },
  };
}

function previewCoachVoice(gender: OnlineGender) {
  const preview = createArabicVoiceDirector(() => true, gender);
  preview.unlock();
  preview.speak(
    gender === "female"
      ? "صوت المدرب الذكي مفعّل، جاهزين للتقييم يا بطلة"
      : "صوت المدرب الذكي مفعّل، جاهزين للتقييم يا بطل",
    true,
  );
}

export function BodyScanCockpit({
  gender,
  femaleStage,
  accentRgb,
  onGoToWorkoutScan,
}: {
  readonly gender: OnlineGender;
  readonly femaleStage: FemaleStage;
  readonly accentRgb: string;
  readonly onGoToWorkoutScan: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const c = useBodyScanController({ videoRef, canvasRef, gender, femaleStage, accentRgb });

  return (
    <div className={styles.shell}>
      <BodyScanHeroCard view={c.view} hasReport={c.report !== null} />
      {c.report ? (
        <BodyScanReportView
          report={c.report}
          onRetake={() => {
            c.setReport(null);
            void c.start();
          }}
          onGoToWorkoutScan={onGoToWorkoutScan}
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
                data-mirrored={c.facingMode === "user" ? "true" : "false"}
              />
              <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
              {!c.cameraActive && (
                <div className={styles.emptyStage}>
                  <div className={styles.emptyInner}>
                    <span className={styles.emptyIcon}>
                      <Icon name="spark" />
                    </span>
                    <h2 className={styles.emptyTitle}>
                      {c.loading
                        ? "جارٍ تهيئة محرك التقييم..."
                        : "جاهز لتقييم جسمك وقوامك (اليوم 1)"}
                    </h2>
                    <p className={styles.emptyText}>
                      قف على بُعد مترين أمام الكاميرا وسيقوم الموجّه الصوتي بإرشادك تلقائياً لأفضل
                      زاوية أمامية وجانبية.
                    </p>
                  </div>
                </div>
              )}
            </div>
            <div className={styles.cueBanner} aria-live="polite">
              <p className={styles.cueText}>{c.framing.cueAr}</p>
              <span className={styles.phaseBadge}>
                {c.view === "front" ? "اللقطة الأمامية" : "اللقطة الجانبية 90°"}
              </span>
            </div>
            {c.errorMsg && (
              <p className={styles.errorBox} role="alert">
                {c.errorMsg}
              </p>
            )}
            <BodyScanToolbar
              cameraActive={c.cameraActive}
              loading={c.loading}
              view={c.view}
              facingMode={c.facingMode}
              devices={c.devices}
              selectedDeviceId={c.selectedDeviceId}
              onStart={() => {
                void c.start();
              }}
              onCapture={c.captureNow}
              onStop={c.stop}
              onSwitchFacing={() => {
                const next = c.facingMode === "user" ? "environment" : "user";
                c.setFacingMode(next);
                c.setSelectedDeviceId("");
                if (c.cameraActive) void c.start("", next);
              }}
              onSelectDevice={(id) => {
                c.setSelectedDeviceId(id);
                if (c.cameraActive) void c.start(id, c.facingMode);
              }}
            />
          </div>
          <BodyScanSideGuide
            view={c.view}
            framing={c.framing}
            countdown={c.countdown}
            voiceOn={c.voiceOn}
            cameraActive={c.cameraActive}
            onToggleVoice={() => {
              const next = !c.voiceOn;
              c.setVoiceOn(next);
              if (next) previewCoachVoice(gender);
            }}
          />
        </div>
      )}
    </div>
  );
}
