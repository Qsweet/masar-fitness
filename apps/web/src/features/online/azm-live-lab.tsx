"use client";

import Image from "next/image";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { cx } from "@/lib/cx";
import {
  GUIDED_STEPS,
  LAB_GOALS,
  type LabGoalId,
  type LabGoalSpec,
  type ZoneLevel,
} from "./azm-live-lab-data";
import styles from "./azm-live-lab.module.css";

const SCAN_WIDTH = 768;
const SCAN_HEIGHT = 1024;
const PACE_MS = 1000;
const PACE_CYCLE = 5;
const LOWER_END = 3;
const HOLD_END = 4;
const TICK_HZ = 660;
const TICK_GAIN = 0.04;
const TICK_SEC = 0.08;

let sharedLabAudioCtx: AudioContext | null = null;

function pulseAudioTick() {
  if (typeof window === "undefined") return;
  try {
    sharedLabAudioCtx ??= new window.AudioContext();
    if (sharedLabAudioCtx.state === "suspended") {
      void sharedLabAudioCtx.resume();
    }
    const ctx = sharedLabAudioCtx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = TICK_HZ;
    gain.gain.value = TICK_GAIN;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + TICK_SEC);
  } catch {
    // تجاهل قيود الصوت التلقائي
  }
}

function pacePhaseLabel(step: number): string {
  const pos = step % PACE_CYCLE;
  if (pos < LOWER_END) return "انزل بتحكم — 3 ثوانٍ";
  if (pos < HOLD_END) return "اثبت بالأسفل — ثانية";
  return "اصعد بقوة — ثانية";
}

function zoneClass(level: ZoneLevel): string | undefined {
  if (level === "primary") return styles.hotspotPrimary;
  if (level === "secondary") return styles.hotspotSecondary;
  return styles.hotspotIdle;
}

function zoneChipClass(level: ZoneLevel): string | undefined {
  if (level === "primary") return styles.chipPrimary;
  if (level === "secondary") return styles.chipSecondary;
  return undefined;
}

const ZONE_META = [
  { key: "upper", label: "الجزء العلوي", pos: styles.hotspotUpper },
  { key: "core", label: "الجذع", pos: styles.hotspotCore },
  { key: "posterior", label: "التوازن والورك", pos: styles.hotspotPosterior },
  { key: "quads", label: "الأرجل", pos: styles.hotspotQuads },
] as const;

function BiomechanicalFigure({ zones }: { readonly zones: LabGoalSpec["zones"] }) {
  return (
    <div className={styles.figureStage}>
      <div className={styles.scanHeader}>
        <span className={styles.scanBadge} dir="ltr">
          <i className={styles.scanLiveDot} aria-hidden="true" />
          YALLA START 3D BIO-SCAN
        </span>
        <div className={styles.legend}>
          <span>
            <i className={styles.dotGold} /> أساسي
          </span>
          <span>
            <i className={styles.dotCyan} /> مساند
          </span>
        </div>
      </div>
      <div className={styles.scanViewport}>
        <Image
          src="/online/azm-lab-scan.jpg"
          alt=""
          width={SCAN_WIDTH}
          height={SCAN_HEIGHT}
          className={styles.scanImg}
          sizes="(max-width: 850px) 86vw, 340px"
        />
        <span className={styles.scanLine} aria-hidden="true" />
        {ZONE_META.map((item) => (
          <span
            key={item.key}
            className={cx(styles.hotspot, item.pos, zoneClass(zones[item.key]))}
            aria-hidden="true"
          />
        ))}
      </div>
      <div className={styles.zoneChips}>
        {ZONE_META.map((item) => (
          <span key={item.key} className={cx(styles.zoneChip, zoneChipClass(zones[item.key]))}>
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function useDemoPacer(active: boolean, setStep: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      pulseAudioTick();
      setStep((prev) => prev + 1);
    }, PACE_MS);
    return () => {
      clearInterval(id);
    };
  }, [active, setStep]);
}

function GuidedJourneyStrip() {
  return (
    <div className={styles.stepsStrip} aria-label="رحلتك داخل يلا ستارت في ثلاث خطوات">
      {GUIDED_STEPS.map((step) => (
        <div key={step.num} className={styles.stepCard}>
          <span className={styles.stepNum} dir="ltr">
            {step.num}
          </span>
          <div className={styles.stepCopy}>
            <strong>{step.title}</strong>
            <p>{step.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function LabTelemetry({
  goal,
  pacing,
  paceStep,
  offerHref,
  onTogglePace,
}: {
  readonly goal: LabGoalSpec;
  readonly pacing: boolean;
  readonly paceStep: number;
  readonly offerHref: string;
  readonly onTogglePace: () => void;
}) {
  return (
    <div className={styles.telemetry}>
      <p className={styles.subtitle}>{goal.subtitle}</p>
      <dl className={styles.metrics}>
        <div>
          <dt>مدة الجلسة</dt>
          <dd>{goal.duration}</dd>
        </div>
        <div>
          <dt>إيقاع الأداء</dt>
          <dd dir="ltr">{goal.tempo}</dd>
        </div>
        <div>
          <dt>هدف البروتين</dt>
          <dd>{goal.protein}</dd>
        </div>
        <div>
          <dt>وتيرة الأسبوع</dt>
          <dd>{goal.sessions}</dd>
        </div>
      </dl>
      <div className={styles.curveBox}>
        <span>منحنى التطور المتوقع خلال 42 يومًا</span>
        <svg viewBox="0 0 220 74" className={styles.curveSvg} aria-hidden="true">
          <path d={goal.curvePath} className={styles.curveLine} />
        </svg>
      </div>
      <div className={styles.pacerBar}>
        <button type="button" className={styles.pacerBtn} onClick={onTogglePace}>
          {pacing ? "إيقاف تجربة الإيقاع" : "جرّب إيقاع 3-1-1 الآن"}
        </button>
        <span className={styles.pacerStatus} aria-live="polite">
          {pacing ? pacePhaseLabel(paceStep) : "اضغط لتجربة موجه الإيقاع الحي"}
        </span>
      </div>
      <a href={offerHref} className="bs-button bs-button-dark">
        ابدأ خطة {goal.label} الآن ←
      </a>
    </div>
  );
}

/**
 * مختبر الأداء التفاعلي لعَزْم (Touch-Before-You-Buy):
 * يتيح للزائر اختيار هدفه ومعاينة تنشيط العضلات، الأرقام العلمية، وتجربة إيقاع 3-1-1 مباشرة قبل الاشتراك.
 */
export function AzmLiveLab({ offerHref }: { readonly offerHref: string }) {
  const [goalId, setGoalId] = useState<LabGoalId>("fat_loss");
  const [pacing, setPacing] = useState(false);
  const [paceStep, setPaceStep] = useState(0);
  useDemoPacer(pacing, setPaceStep);
  const goal = LAB_GOALS.find((g) => g.id === goalId) ?? LAB_GOALS[0];
  if (!goal) return null;

  return (
    <section className={styles.wrap} aria-labelledby="azm-live-lab-title">
      <GuidedJourneyStrip />
      <div className={styles.labCard}>
        <div className={styles.labHead}>
          <div>
            <span className={styles.kicker}>مختبر الأداء التفاعلي — YALLA START LAB</span>
            <h2 id="azm-live-lab-title" className={styles.heading}>
              جرّب ذكاء يلا ستارت على هدفك قبل أن تشترك
            </h2>
          </div>
          <div className={styles.goalTabs} role="tablist" aria-label="اختر هدفك التدريبي">
            {LAB_GOALS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={item.id === goal.id}
                className={cx(styles.goalTab, item.id === goal.id && styles.goalTabActive)}
                onClick={() => {
                  setGoalId(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.labGrid}>
          <BiomechanicalFigure zones={goal.zones} />
          <LabTelemetry
            goal={goal}
            pacing={pacing}
            paceStep={paceStep}
            offerHref={offerHref}
            onTogglePace={() => {
              setPacing((v) => !v);
            }}
          />
        </div>
      </div>
    </section>
  );
}
