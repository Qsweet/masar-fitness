"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { Icon } from "@/components/ui/icon";
import styles from "./pose-coach.module.css";

const TICK_MS = 1000;
const CYCLE_SECONDS = 5;
const LOWER_END = 3;
const HOLD_END = 4;

const PHASE_CUES = {
  lower: "انزل بتحكم — 3 ثوانٍ",
  hold: "اثبت بالأسفل — حافظ على استقامة الظهر",
  rise: "اصعد بقوة وشدّ الجذع!",
} as const;

function cueForTick(tick: number): string {
  const pos = tick % CYCLE_SECONDS;
  if (pos < LOWER_END) return PHASE_CUES.lower;
  if (pos < HOLD_END) return PHASE_CUES.hold;
  return PHASE_CUES.rise;
}

function useLocalCamera() {
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (cameraOn && videoRef.current !== null && streamRef.current !== null) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOn]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
    };
  }, []);

  async function toggleCamera() {
    if (cameraOn) {
      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
      setCameraOn(false);
      return;
    }
    try {
      setCameraError(false);
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      setCameraOn(true);
    } catch {
      setCameraError(true);
    }
  }

  return { cameraOn, cameraError, videoRef, toggleCamera };
}

function PoseControls({
  pacing,
  cameraOn,
  onTogglePace,
  onReset,
  onToggleCamera,
}: {
  readonly pacing: boolean;
  readonly cameraOn: boolean;
  readonly onTogglePace: () => void;
  readonly onReset: () => void;
  readonly onToggleCamera: () => void;
}) {
  return (
    <div className={styles.controls}>
      <button type="button" className="mo-primary" onClick={onTogglePace}>
        {pacing ? "إيقاف موجه الإيقاع" : "بدء موجه الإيقاع الذكي"}
      </button>
      <button type="button" className="mo-secondary" onClick={onReset}>
        تصفير التكرارات
      </button>
      <button type="button" className="mo-secondary" onClick={onToggleCamera}>
        {cameraOn ? "إغلاق كاميرا المحاذاة" : "كاميرا المحاذاة المحلية"}
      </button>
      <Link className="mo-primary" href="/online/scan">
        محلل الأداء الذكي (33 نقطة) ←
      </Link>
    </div>
  );
}

/**
 * مدرب الإيقاع والحركة الذكي على الجهاز (100% محلي في المتصفح بلا رفع أي صورة أو فيديو).
 * يوفّر إيقاع 3-1-1 التفاعلي وعدّاد تكرارات حي مع خيار تفعيل كاميرا محاذاة محلية.
 */
function useScreenWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    void navigator.wakeLock
      .request("screen")
      .then((lock) => {
        sentinel = lock;
      })
      .catch(() => {
        // تجاهل رفض قفل الشاشة في البيئات غير المدعومة
      });
    return () => {
      void sentinel?.release();
    };
  }, [active]);
}

function usePacer(pacing: boolean, setTick: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!pacing) return;
    const id = setInterval(() => {
      setTick((prev) => prev + 1);
    }, TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, [pacing, setTick]);
}

export function PoseCoach() {
  const [pacing, setPacing] = useState(false);
  const [tick, setTick] = useState(0);
  const { cameraOn, cameraError, videoRef, toggleCamera } = useLocalCamera();
  useScreenWakeLock(pacing || cameraOn);
  usePacer(pacing, setTick);

  const repsDone = Math.floor(tick / CYCLE_SECONDS);

  return (
    <section className={styles.coach} aria-label="تحليل الحركة والإيقاع الذكي">
      <div className={styles.head}>
        <h3 className={styles.title}>
          <Icon name="spark" />
          <span>تحليل الحركة وإيقاع الأداء الذكي</span>
        </h3>
        <span className={styles.privacyTag}>معالجة 100% على جهازك — لا يُرفع أي فيديو</span>
      </div>
      <div className={styles.pacerRow} aria-live="polite">
        <div>
          <p className={styles.cue}>{pacing ? cueForTick(tick) : "جاهز لإيقاع الأداء 3-1-1"}</p>
          <p className={styles.sub}>3 ثوانٍ نزول بتحكم ← ثانية ثبات ← ثانية صعود</p>
        </div>
        <div className={styles.repBadge} title="التكرارات المكتملة بالإيقاع">
          <span>{repsDone}</span>
        </div>
      </div>
      {cameraOn && (
        <div className={styles.cameraStage}>
          <video ref={videoRef} autoPlay playsInline muted className={styles.video} />
          <div className={styles.alignOverlay} aria-hidden="true" />
        </div>
      )}
      {cameraError && (
        <p className={styles.sub}>
          تعذّر الوصول للكاميرا — يمكنك استخدام موجه الإيقاع بدون كاميرا.
        </p>
      )}

      <PoseControls
        pacing={pacing}
        cameraOn={cameraOn}
        onTogglePace={() => {
          setPacing((v) => !v);
        }}
        onReset={() => {
          setPacing(false);
          setTick(0);
        }}
        onToggleCamera={() => {
          void toggleCamera();
        }}
      />
    </section>
  );
}
