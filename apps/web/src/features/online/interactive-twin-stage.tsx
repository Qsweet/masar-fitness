"use client";

import Image from "next/image";
import type { AthleteRank, OnlineGender, RecoveryBand } from "@masar/domain";
import { useState } from "react";
import { cx } from "@/lib/cx";
import styles from "./interactive-twin-stage.module.css";

type MuscleZoneId = "upper" | "arms" | "core" | "legs" | "calves";
type BodySide = "front" | "back";

interface ZoneInfo {
  readonly id: MuscleZoneId;
  readonly labelFront: string;
  readonly labelBack: string;
  readonly readyTip: string;
  readonly cautionTip: string;
  readonly topPct: string;
  readonly leftPct: string;
}

const ZONE_IDS: readonly MuscleZoneId[] = ["upper", "arms", "core", "legs", "calves"];

const ZONE_MAP: Readonly<Record<MuscleZoneId, ZoneInfo>> = {
  upper: {
    id: "upper",
    labelFront: "الصدر والكتف",
    labelBack: "الظهر العلوي",
    readyTip: "جاهز لحمل تدريبي كامل (3–4 جولات بإيقاع 3-1-1 مع ثبات الكتف).",
    cautionTip: "خفّض الحمل 20% وركّز على إحماء الكتف وجودة المدى الحركي.",
    topPct: "28%",
    leftPct: "50%",
  },
  arms: {
    id: "arms",
    labelFront: "الذراعين",
    labelBack: "الترايسبس والساعد",
    readyTip: "استجابة ممتازة اليوم — حافظ على تحكم كامل أثناء النزول دون تأرجح.",
    cautionTip: "اكتفِ بجولتين خفيفتين لحماية الأوتار والمفاصل اليوم.",
    topPct: "38%",
    leftPct: "33%",
  },
  core: {
    id: "core",
    labelFront: "البطن والجذع",
    labelBack: "أسفل الظهر",
    readyTip: "مثالي لتمارين الثبات والتنفس العميق لدعم العمود الفقري.",
    cautionTip: "تجنب الضغط المحوري العالي وركّز على إطالة أسفل الظهر والتنفس.",
    topPct: "41%",
    leftPct: "50%",
  },
  legs: {
    id: "legs",
    labelFront: "الفخذ الأمامي",
    labelBack: "الأرداف والخلفية",
    readyTip: "أكبر محرّك لحرق السعرات والقوة — جاهز للسكوات والطعن بإتقان.",
    cautionTip: "أولوية الاستشفاء اليوم: مشي خفيف 15 دقيقة وإطالة للورك والفخذ.",
    topPct: "58%",
    leftPct: "43%",
  },
  calves: {
    id: "calves",
    labelFront: "الساق والكاحل",
    labelBack: "البطة والوتر",
    readyTip: "ثبات ممتاز — أضف تمرين كاحل وبطة لمدة دقيقتين بعد الجلسة.",
    cautionTip: "تمدد لطيف للبطة والقدمين لتحسين تدفق الدم وتخفيف الشد.",
    topPct: "79%",
    leftPct: "57%",
  },
};

const MALE_RANKS: Record<AthleteRank, string> = {
  starter: "مبتدئ يلا ستارت",
  fighter: "مقاتل مثابر",
  champion: "بطل مسار",
  elite: "نخبة الأبطال",
};

const FEMALE_RANKS: Record<AthleteRank, string> = {
  starter: "مبتدئة يلا ستارت",
  fighter: "مقاتلة مثابرة",
  champion: "بطلة مسار",
  elite: "نخبة البطلات",
};

const IMG_W = 768;
const IMG_H = 1024;

function zoneStatusText(
  recoveryBand: RecoveryBand,
  hasTodayCheckIn: boolean,
  todaySetsCount: number,
): string {
  if (!hasTodayCheckIn) return "بانتظار فحص اليوم";
  if (recoveryBand === "caution") return "استشفاء أولاً";
  if (todaySetsCount > 0) return "مُفعّلة اليوم";
  return recoveryBand === "ready" ? "جاهزة بقوة" : "جاهزة للتمرين";
}

function StageTopBar({
  rank,
  gender,
  side,
  onSide,
}: {
  readonly rank: AthleteRank;
  readonly gender: OnlineGender;
  readonly side: BodySide;
  readonly onSide: (next: BodySide) => void;
}) {
  const rankLabel = (gender === "female" ? FEMALE_RANKS : MALE_RANKS)[rank];
  return (
    <div className={styles.topBar}>
      <span className={styles.rankBadge}>التوأم الرقمي · {rankLabel}</span>
      <div className={styles.viewToggle} role="group" aria-label="عرض الجسم">
        <button
          type="button"
          className={cx(styles.viewBtn, side === "front" && styles.viewBtnActive)}
          onClick={() => { onSide("front"); }}
        >
          أمامي
        </button>
        <button
          type="button"
          className={cx(styles.viewBtn, side === "back" && styles.viewBtnActive)}
          onClick={() => { onSide("back"); }}
        >
          خلفي
        </button>
      </div>
    </div>
  );
}

function ZoneInspector({
  zone,
  side,
  isCaution,
  statusLabel,
  todaySetsCount,
  sessionTitle,
}: {
  readonly zone: ZoneInfo;
  readonly side: BodySide;
  readonly isCaution: boolean;
  readonly statusLabel: string;
  readonly todaySetsCount: number;
  readonly sessionTitle?: string | undefined;
}) {
  return (
    <div className={styles.inspector} aria-live="polite">
      <div className={styles.inspectorHead}>
        <strong className={styles.inspectorTitle}>
          {side === "front" ? zone.labelFront : zone.labelBack}
        </strong>
        <span className={cx(styles.statusChip, isCaution && styles.statusCaution)}>
          {statusLabel}
        </span>
      </div>
      <p className={styles.inspectorTip}>{isCaution ? zone.cautionTip : zone.readyTip}</p>
      <div className={styles.metaRow}>
        <span>
          <i className={styles.liveDot} aria-hidden="true" />
          تحديث فوري · {todaySetsCount} جولات اليوم
        </span>
        {sessionTitle !== undefined && <span>تركيز اليوم: {sessionTitle}</span>}
      </div>
    </div>
  );
}

function TwinFigureStage({
  gender,
  side,
  selected,
  isCaution,
  onSelect,
}: {
  readonly gender: OnlineGender;
  readonly side: BodySide;
  readonly selected: MuscleZoneId;
  readonly isCaution: boolean;
  readonly onSelect: (id: MuscleZoneId) => void;
}) {
  const imgSrc =
    gender === "female"
      ? side === "front"
        ? "/online/twin-female-front.jpg"
        : "/online/twin-female-back.jpg"
      : side === "front"
        ? "/online/twin-front.jpg"
        : "/online/twin-back.jpg";
  return (
    <div className={styles.figureFrame}>
      <Image
        src={imgSrc}
        alt={side === "front" ? "التوأم الرقمي التشريحي — العرض الأمامي" : "التوأم الرقمي التشريحي — العرض الخلفي"}
        width={IMG_W}
        height={IMG_H}
        sizes="(max-width: 64rem) 288px, 320px"
        className={styles.figureImg}
        priority
      />
      <div className={styles.scanBeam} aria-hidden="true" />
      {ZONE_IDS.map((id) => {
        const z = ZONE_MAP[id];
        const active = selected === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={side === "front" ? z.labelFront : z.labelBack}
            aria-pressed={active}
            style={{ top: z.topPct, left: z.leftPct }}
            className={cx(
              styles.hotspot,
              active && styles.hotspotActive,
              active && isCaution && styles.hotspotCaution,
            )}
            onClick={() => { onSelect(id); }}
          />
        );
      })}
    </div>
  );
}

/**
 * مسرح التوأم الرقمي السينمائي التفاعلي: مجسّم تشريحي ثلاثي الأبعاد (أمامي/خلفي)
 * مضغوط تلقائيًا عبر Next Image (WebP/AVIF خفيف) مع نقاط لمس عضلية حية بلا أي قصّ.
 */
export function InteractiveTwinStage({
  todaySetsCount,
  recoveryBand,
  hasTodayCheckIn,
  rank,
  gender = "male",
  sessionTitle,
}: {
  readonly todaySetsCount: number;
  readonly recoveryBand: RecoveryBand;
  readonly hasTodayCheckIn: boolean;
  readonly rank: AthleteRank;
  readonly gender?: OnlineGender;
  readonly sessionTitle?: string | undefined;
}) {
  const [selected, setSelected] = useState<MuscleZoneId>("legs");
  const [side, setSide] = useState<BodySide>("front");
  const activeZone = ZONE_MAP[selected];
  const isCaution = hasTodayCheckIn && recoveryBand === "caution";
  const statusLabel = zoneStatusText(recoveryBand, hasTodayCheckIn, todaySetsCount);

  return (
    <div
      className={cx(
        styles.stage,
        hasTodayCheckIn && recoveryBand === "ready" && styles.stageReady,
        isCaution && styles.stageCaution,
      )}
    >
      <StageTopBar rank={rank} gender={gender} side={side} onSide={setSide} />
      <TwinFigureStage gender={gender} side={side} selected={selected} isCaution={isCaution} onSelect={setSelected} />
      <div className={styles.zonePills} role="tablist" aria-label="اختر المجموعة العضلية">
        {ZONE_IDS.map((id) => {
          const z = ZONE_MAP[id];
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected === id}
              className={cx(styles.pill, selected === id && styles.pillActive)}
              onClick={() => { setSelected(id); }}
            >
              {side === "front" ? z.labelFront : z.labelBack}
            </button>
          );
        })}
      </div>
      <ZoneInspector
        zone={activeZone}
        side={side}
        isCaution={isCaution}
        statusLabel={statusLabel}
        todaySetsCount={todaySetsCount}
        sessionTitle={sessionTitle}
      />
    </div>
  );
}
