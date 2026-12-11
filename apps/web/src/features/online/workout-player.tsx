"use client";

import {
  getSessionBiomechanics,
  type FemaleStage,
  type OnlineGender,
  type SessionBiomechanics,
} from "@masar/domain";
import Image from "next/image";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { LoggedSetSummary } from "@/server/online/twin";
import { FormScanCockpit } from "./form-scan-cockpit";
import { RestTimer, SetLogger } from "./workout-tools";
import styles from "./workout-player.module.css";

function MiniLegSvg({ primary }: { readonly primary: boolean }) {
  return (
    <svg className={styles.miniAnatomy} viewBox="0 0 60 88" aria-hidden="true">
      <rect className={styles.bodyBase} x="16" y="6" width="28" height="22" rx="8" />
      <rect
        className={primary ? styles.musclePrimary : styles.bodyBase}
        x="14"
        y="30"
        width="13"
        height="30"
        rx="6"
      />
      <rect
        className={primary ? styles.musclePrimary : styles.bodyBase}
        x="33"
        y="30"
        width="13"
        height="30"
        rx="6"
      />
      <rect
        className={primary ? styles.bodyBase : styles.muscleSecondary}
        x="16"
        y="62"
        width="10"
        height="22"
        rx="5"
      />
      <rect
        className={primary ? styles.bodyBase : styles.muscleSecondary}
        x="34"
        y="62"
        width="10"
        height="22"
        rx="5"
      />
    </svg>
  );
}

const HEAD_Y_SQUAT = 28;
const HEAD_Y_STAND = 16;

function PhaseFigureSvg({ pose }: { readonly pose: "stand" | "squat" | "rise" }) {
  const isSquat = pose === "squat";
  return (
    <svg className={styles.phaseSvg} viewBox="0 0 80 100" aria-hidden="true">
      <circle
        className={styles.phaseStroke}
        cx="40"
        cy={isSquat ? HEAD_Y_SQUAT : HEAD_Y_STAND}
        r="7"
      />
      {isSquat ? (
        <>
          <path className={styles.phaseStroke} d="M40 35 L32 58 L52 62 L46 88" />
          <path className={styles.phaseStroke} d="M38 42 L62 42" />
        </>
      ) : (
        <>
          <path className={styles.phaseStroke} d="M40 23 L40 56 L34 88 M40 56 L46 88" />
          <path className={styles.phaseStroke} d="M26 36 L54 36" />
        </>
      )}
    </svg>
  );
}

function AiMotionReticleBox() {
  return (
    <div className={styles.aiBox}>
      <div className={styles.aiMeta}>
        <span className={styles.aiChip}>
          <Icon name="spark" />
        </span>
        <strong className={styles.aiTitle}>تحليل الحركة بالذكاء الاصطناعي</strong>
        <span className={styles.aiSub}>تتبّع زوايا المفاصل وإيقاع الأداء 3-1-1 محلياً</span>
      </div>
      <div className={styles.reticle} aria-hidden="true">
        <svg className={styles.skeletonSvg} viewBox="0 0 100 100">
          <circle className={styles.skelLine} cx="52" cy="20" r="8" />
          <path className={styles.skelLine} d="M50 28 L38 56 L62 60 L54 88" />
          <path className={styles.skelLine} d="M48 36 L78 36" />
          <circle className={styles.skelJoint} cx="48" cy="36" r="4" />
          <circle className={styles.skelJoint} cx="38" cy="56" r="4.5" />
          <circle className={styles.skelJoint} cx="62" cy="60" r="4.5" />
          <circle className={styles.skelJoint} cx="54" cy="88" r="4" />
        </svg>
      </div>
    </div>
  );
}

function SideHudStack({ bio }: { readonly bio: SessionBiomechanics }) {
  return (
    <aside className={styles.hudStack} aria-label="العضلات وإرشادات الأداء">
      <div className={styles.hudCard}>
        <div className={styles.muscleRow}>
          <MiniLegSvg primary />
          <div>
            <span className={styles.muscleLabel}>العضلات الرئيسية</span>
            <strong className={styles.muscleList}>{bio.primaryMuscles}</strong>
          </div>
        </div>
      </div>

      <div className={styles.hudCard}>
        <div className={styles.muscleRow}>
          <MiniLegSvg primary={false} />
          <div>
            <span className={styles.muscleLabel}>العضلات المساندة</span>
            <strong className={styles.muscleList}>{bio.secondaryMuscles}</strong>
          </div>
        </div>
      </div>

      <div className={styles.hudCard}>
        <span className={styles.muscleLabel}>إرشادات الأداء</span>
        <ul className={styles.cueList}>
          {bio.cues.map((cue) => (
            <li key={cue} className={styles.cueItem}>
              <span className={styles.cueCheck}>
                <Icon name="check" />
              </span>
              <span>{cue}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.prescriptionPill}>
        <Icon name="calendar" />
        <span>{bio.prescription}</span>
      </div>
    </aside>
  );
}

function HeroVisualStage({ imageUrl }: { readonly imageUrl?: string | undefined }) {
  return (
    <div className={styles.visualCard}>
      <Image
        src={imageUrl ?? "/online/yalla-start-squat-twin.jpg"}
        alt=""
        width={1200}
        height={800}
        sizes="(min-width: 64rem) 46vw, 100vw"
        className={styles.visualImg}
      />
      <div className={styles.visualVignette} aria-hidden="true" />
      <div className={styles.radarRing} aria-hidden="true" />
    </div>
  );
}

function PhasesShowcase({
  bio,
  activePhase,
  onSelect,
}: {
  readonly bio: SessionBiomechanics;
  readonly activePhase: number;
  readonly onSelect: (num: number) => void;
}) {
  return (
    <div className={styles.bottomShowcase}>
      <ol className={styles.phasesStrip} aria-label="مراحل الأداء">
        {bio.phases.map((phase) => (
          <li key={phase.num}>
            <button
              type="button"
              className={cx(styles.phaseCard, activePhase === phase.num && styles.phaseCardActive)}
              onClick={() => {
                onSelect(phase.num);
              }}
            >
              <PhaseFigureSvg pose={phase.pose} />
              <span className={styles.phasePill}>{phase.title}</span>
              <span className={styles.phaseHint}>{phase.hint}</span>
            </button>
          </li>
        ))}
      </ol>
      <AiMotionReticleBox />
    </div>
  );
}

function SmartCameraToggleBar({
  enabled,
  onToggle,
}: {
  readonly enabled: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className={styles.smartCamBar}>
      <div className={styles.smartCamCopy}>
        <span className={styles.smartCamBadge}>
          <Icon name="spark" />
          <span>وضع المتابعة الذكية بالكاميرا · 33 نقطة</span>
        </span>
        <p className={styles.smartCamSub}>
          فعّل الكاميرا لعدّ التكرارات تلقائياً وقياس الزوايا والسرعة أثناء تمرينك — 100% محلياً على
          جهازك بدون رفع أي فيديو.
        </p>
      </div>
      <button
        type="button"
        className={enabled ? "mo-secondary" : "mo-primary"}
        aria-pressed={enabled}
        onClick={onToggle}
      >
        {enabled ? "إغلاق وضع الكاميرا الذكية" : "تفعيل المتابعة الذكية بالكاميرا"}
      </button>
    </div>
  );
}

function CorrectiveWarmupBanner({ priorityAr }: { readonly priorityAr: string }) {
  return (
    <div className={styles.smartCamBar} role="region" aria-label="إحماء تصحيحي مخصص">
      <div className={styles.smartCamCopy}>
        <span className={styles.smartCamBadge}><Icon name="spark" /><span>إحماء تصحيحي مخصص لك (3 دقائق) · بناءً على تقييم قوامك</span></span>
        <p className={styles.smartCamSub}>أولويتك المرصودة: <strong>{priorityAr}</strong> — ابدأ بجولتين تفعيل خفيفتين (10 تكرارات بتحكم بطيء) قبل الدخول للتمرين الأساسي.</p>
      </div>
    </div>
  );
}

interface WorkoutPlayerProps {
  readonly title: string;
  readonly activityKey: string;
  readonly loggedSets: readonly LoggedSetSummary[];
  readonly blockTitles?: readonly string[] | undefined;
  readonly imageUrl?: string | undefined;
  readonly gender?: OnlineGender | undefined;
  readonly femaleStage?: FemaleStage | undefined;
  readonly posturePriority?: string | undefined;
  readonly customBio?: Pick<SessionBiomechanics, "primaryMuscles" | "secondaryMuscles" | "prescription" | "defaultRestSeconds" | "cues"> | undefined;
}

export function WorkoutPlayer({
  title, activityKey, loggedSets, blockTitles, imageUrl, customBio,
  gender = "male", femaleStage = "standard", posturePriority,
}: WorkoutPlayerProps) {
  const [activePhase, setActivePhase] = useState(2);
  const [restSignal, setRestSignal] = useState(0);
  const [smartCameraOn, setSmartCameraOn] = useState(false);
  const [syncedReps, setSyncedReps] = useState<{ count: number; seq: number } | undefined>(undefined);
  const baseBio = getSessionBiomechanics(activityKey);
  const bio: SessionBiomechanics = customBio === undefined ? baseBio : { ...baseBio, ...customBio };

  return (
    <section className={styles.arena} aria-label="مسرح تمرين اليوم التفاعلي">
      <header className={styles.heroHeader}>
        <h1 className={styles.heroTitle}>{title}</h1>
        <div className={styles.heroSubRow}>
          <span className={styles.heroKicker}>تمرين اليوم</span>
          <span className={styles.heroAccentLine} aria-hidden="true" />
        </div>
      </header>
      {posturePriority && <CorrectiveWarmupBanner priorityAr={posturePriority} />}
      <SmartCameraToggleBar enabled={smartCameraOn} onToggle={() => { setSmartCameraOn((v) => !v); }} />
      {smartCameraOn && (
        <FormScanCockpit
          gender={gender} femaleStage={femaleStage} compact
          onApplyReps={(count) => { setSyncedReps((prev) => ({ count, seq: (prev?.seq ?? 0) + 1 })); setSmartCameraOn(false); }}
        />
      )}
      <div className={styles.toolsGrid}>
        <SetLogger activityKey={activityKey} loggedSets={loggedSets} blockTitles={blockTitles ?? []} syncedReps={syncedReps} onSetSaved={() => { setRestSignal((n) => n + 1); }} />
        <RestTimer defaultSeconds={bio.defaultRestSeconds} autoStartSignal={restSignal} />
      </div>
      <div className={styles.heroGrid}>
        <HeroVisualStage imageUrl={imageUrl} />
        <SideHudStack bio={bio} />
      </div>
      <PhasesShowcase bio={bio} activePhase={activePhase} onSelect={setActivePhase} />
    </section>
  );
}
