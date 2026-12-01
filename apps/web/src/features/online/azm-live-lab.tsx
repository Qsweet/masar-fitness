"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { cx } from "@/lib/cx";
import styles from "./azm-live-lab.module.css";

type LabGoalId = "fat_loss" | "muscle" | "strength" | "recovery";
type ZoneLevel = "primary" | "secondary" | "idle";

interface LabGoalSpec {
  readonly id: LabGoalId;
  readonly label: string;
  readonly subtitle: string;
  readonly duration: string;
  readonly tempo: string;
  readonly protein: string;
  readonly sessions: string;
  readonly curvePath: string;
  readonly zones: {
    readonly upper: ZoneLevel;
    readonly core: ZoneLevel;
    readonly quads: ZoneLevel;
    readonly posterior: ZoneLevel;
  };
}

const LAB_GOALS: readonly LabGoalSpec[] = [
  {
    id: "fat_loss",
    label: "حرق الدهون",
    subtitle: "كثافة متصاعدة + إيقاع محكم يحافظ على الكتلة العضلية ويرفع معدل الحرق.",
    duration: "22 دقيقة",
    tempo: "3-1-1",
    protein: "1.8 جم/كجم",
    sessions: "5 جلسات/أسبوع",
    curvePath: "M 8 64 C 46 60, 82 48, 126 32 S 184 18, 212 12",
    zones: { upper: "secondary", core: "primary", quads: "primary", posterior: "secondary" },
  },
  {
    id: "muscle",
    label: "بناء العضل",
    subtitle: "تدرّج أسبوعي في الجولات والتحكم البطئ (TUT) لتحفيز النمو العضلي بأمان.",
    duration: "26 دقيقة",
    tempo: "4-1-1",
    protein: "2.0 جم/كجم",
    sessions: "4 جلسات/أسبوع",
    curvePath: "M 8 66 C 48 56, 90 42, 134 26 S 182 14, 212 10",
    zones: { upper: "primary", core: "secondary", quads: "primary", posterior: "primary" },
  },
  {
    id: "strength",
    label: "القوة واللياقة",
    subtitle: "توازن بين قوة الجذع والأطراف والانفجار الحركي لرفع أدائك اليومي.",
    duration: "20 دقيقة",
    tempo: "3-1-X",
    protein: "1.7 جم/كجم",
    sessions: "4 جلسات/أسبوع",
    curvePath: "M 8 62 C 50 52, 96 38, 140 24 S 184 16, 212 11",
    zones: { upper: "primary", core: "primary", quads: "secondary", posterior: "primary" },
  },
  {
    id: "recovery",
    label: "الاستشفاء والمرونة",
    subtitle: "تحرير المفاصل وتنشيط الجذع العميق لتسريع التعافي وتقليل الشدّ العضلي.",
    duration: "16 دقيقة",
    tempo: "2-2-2",
    protein: "1.5 جم/كجم",
    sessions: "3 جلسات/أسبوع",
    curvePath: "M 8 60 C 52 54, 96 44, 142 30 S 186 22, 212 16",
    zones: { upper: "secondary", core: "primary", quads: "secondary", posterior: "primary" },
  },
];

const GUIDED_STEPS = [
  {
    num: "01",
    title: "خصّص خطتك في دقيقتين",
    detail: "اختر هدفك وأوقاتك وأطعمتك المفضلة ليبني عَزْم جدولك فورًا.",
  },
  {
    num: "02",
    title: "تدرّب بإيقاع ذكي واضح",
    detail: "كل تمرين بمراحل مصوّرة، مؤقّت راحة، وعدّاد إيقاع 3-1-1.",
  },
  {
    num: "03",
    title: "راقب التوأم الرقمي والتعافي",
    detail: "كل جولة وكوب ماء يحدّث جاهزيتك ورتبتك وتقدمك الأسبوعي.",
  },
] as const;

const PACE_MS = 1000;
const PACE_CYCLE = 5;
const LOWER_END = 3;
const HOLD_END = 4;
const TICK_HZ = 660;
const TICK_GAIN = 0.04;
const TICK_SEC = 0.08;

function pulseAudioTick() {
  if (typeof window === "undefined") return;
  try {
    const ctx = new window.AudioContext();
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
  if (level === "primary") return styles.zonePrimary;
  if (level === "secondary") return styles.zoneSecondary;
  return styles.zoneIdle;
}

function BiomechanicalFigure({ zones }: { readonly zones: LabGoalSpec["zones"] }) {
  return (
    <div className={styles.figureStage}>
      <span className={styles.scanLine} aria-hidden="true" />
      <svg className={styles.figureSvg} viewBox="0 0 180 240" fill="none" aria-hidden="true">
        <circle cx="90" cy="30" r="15" className={styles.skeletonStroke} />
        <path d="M90 45v16" className={styles.skeletonStroke} />
        <path
          d="M54 64c12-6 60-6 72 0l-6 42H60l-6-42Z"
          className={cx(styles.zoneBase, zoneClass(zones.upper))}
        />
        <rect
          x="66"
          y="108"
          width="48"
          height="32"
          rx="10"
          className={cx(styles.zoneBase, zoneClass(zones.core))}
        />
        <path d="M52 68 38 122M128 68l14 54" className={styles.skeletonStroke} />
        <path
          d="M65 144h21l-5 58H64l1-58Zm29 0h21l1 58H99l-5-58Z"
          className={cx(styles.zoneBase, zoneClass(zones.quads))}
        />
        <circle
          cx="90"
          cy="144"
          r="7"
          className={cx(styles.zoneBase, zoneClass(zones.posterior))}
        />
        <path d="M72 204v24M108 204v24" className={styles.skeletonStroke} />
      </svg>
      <div className={styles.legend}>
        <span>
          <i className={styles.dotGold} /> تركيز أساسي
        </span>
        <span>
          <i className={styles.dotCyan} /> تنشيط مساند
        </span>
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
    <div className={styles.stepsStrip} aria-label="رحلتك داخل عَزْم في ثلاث خطوات">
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
            <span className={styles.kicker}>مختبر الأداء التفاعلي — AZM LAB</span>
            <h2 id="azm-live-lab-title" className={styles.heading}>
              جرّب ذكاء عَزْم على هدفك قبل أن تشترك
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
