"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./workout-player.module.css";

const REST_SHORT_SEC = 45;
const REST_MEDIUM_SEC = 60;
const REST_LONG_SEC = 90;
const PRESET_SECONDS = [REST_SHORT_SEC, REST_MEDIUM_SEC, REST_LONG_SEC] as const;
const DEFAULT_REST_SECONDS = REST_MEDIUM_SEC;
const TICK_MS = 250;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MIN = 60;
const CHIME_HZ = 880;
const CHIME_GAIN = 0.08;
const CHIME_DURATION_SEC = 0.22;
const HAPTIC_PULSE_MS = 45;

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / SECONDS_PER_MIN);
  const secs = totalSeconds % SECONDS_PER_MIN;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

let sharedRestAudioCtx: AudioContext | null = null;

function playRestCompleteCue() {
  if (typeof window === "undefined") return;
  try {
    if ("vibrate" in navigator) {
      navigator.vibrate([HAPTIC_PULSE_MS, HAPTIC_PULSE_MS, HAPTIC_PULSE_MS]);
    }
    sharedRestAudioCtx ??= new window.AudioContext();
    if (sharedRestAudioCtx.state === "suspended") {
      void sharedRestAudioCtx.resume();
    }
    const ctx = sharedRestAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = CHIME_HZ;
    gain.gain.value = CHIME_GAIN;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + CHIME_DURATION_SEC);
  } catch {
    // تجاهل قيود الصوت في المتصفح عند عدم وجود تفاعل مسبق
  }
}

function TimerControls({
  running,
  seconds,
  onToggle,
  onPreset,
}: {
  readonly running: boolean;
  readonly seconds: number;
  readonly onToggle: () => void;
  readonly onPreset: (preset: number) => void;
}) {
  return (
    <div className={styles.timerButtons}>
      <button type="button" className="mo-primary" onClick={onToggle}>
        {running ? "إيقاف مؤقت" : seconds === 0 ? "إعادة المؤقّت" : "بدء المؤقّت"}
      </button>
      {PRESET_SECONDS.map((preset) => (
        <button
          key={preset}
          type="button"
          className={styles.presetBtn}
          onClick={() => {
            onPreset(preset);
          }}
        >
          {preset}ث
        </button>
      ))}
    </div>
  );
}

/** مؤقّت راحة دقيق مبني على Date.now() (لا ينحرف عند قفل الجوال) ويبدأ تلقائيًا مع تسجيل كل جولة. */
export function RestTimer({
  defaultSeconds = DEFAULT_REST_SECONDS,
  autoStartSignal = 0,
}: {
  readonly defaultSeconds?: number;
  readonly autoStartSignal?: number;
}) {
  const [seconds, setSeconds] = useState(defaultSeconds);
  const [endAtMs, setEndAtMs] = useState<number | null>(null);
  const lastSignalRef = useRef(autoStartSignal);

  useEffect(() => {
    if (autoStartSignal > lastSignalRef.current) {
      lastSignalRef.current = autoStartSignal;
      setSeconds(defaultSeconds);
      setEndAtMs(Date.now() + defaultSeconds * MS_PER_SECOND);
    }
  }, [autoStartSignal, defaultSeconds]);

  useEffect(() => {
    if (endAtMs === null) return;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endAtMs - Date.now()) / MS_PER_SECOND));
      setSeconds(remaining);
      if (remaining <= 0) {
        setEndAtMs(null);
        playRestCompleteCue();
      }
    }, TICK_MS);
    return () => {
      clearInterval(id);
    };
  }, [endAtMs]);

  const running = endAtMs !== null;
  function handleToggle(): void {
    if (running) {
      setEndAtMs(null);
      return;
    }
    const startSec = seconds === 0 ? defaultSeconds : seconds;
    setSeconds(startSec);
    setEndAtMs(Date.now() + startSec * MS_PER_SECOND);
  }

  return (
    <div className={styles.timerCard}>
      <p className={styles.muscleLabel}>مؤقّت الراحة بين الجولات (يعمل تلقائيًا بعد كل جولة)</p>
      <div className={styles.timerReadout} dir="ltr" aria-live="polite">
        {formatClock(seconds)}
      </div>
      <TimerControls
        running={running}
        seconds={seconds}
        onToggle={handleToggle}
        onPreset={(preset) => {
          setSeconds(preset);
          setEndAtMs(Date.now() + preset * MS_PER_SECOND);
        }}
      />
    </div>
  );
}
