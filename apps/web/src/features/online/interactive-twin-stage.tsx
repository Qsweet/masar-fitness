"use client";

import type { AthleteRank, RecoveryBand } from "@masar/domain";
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
}

const ZONE_IDS: readonly MuscleZoneId[] = ["upper", "arms", "core", "legs", "calves"];

const ZONE_MAP: Readonly<Record<MuscleZoneId, ZoneInfo>> = {
  upper: {
    id: "upper",
    labelFront: "الصدر والكتف",
    labelBack: "الظهر العلوي",
    readyTip: "جاهز لحمل تدريبي كامل (3–4 جولات بإيقاع 3-1-1 مع ثبات الكتف).",
    cautionTip: "خفّض الحمل 20% وركّز على إحماء الكتف وجودة المدى الحركي.",
  },
  arms: {
    id: "arms",
    labelFront: "الذراعين",
    labelBack: "الترايسبس والساعد",
    readyTip: "استجابة ممتازة اليوم — حافظ على تحكم كامل أثناء النزول دون تأرجح.",
    cautionTip: "اكتفِ بجولتين خفيفتين لحماية الأوتار والمفاصل اليوم.",
  },
  core: {
    id: "core",
    labelFront: "البطن والجذع",
    labelBack: "أسفل الظهر",
    readyTip: "مثالي لتمارين الثبات والتنفس العميق لدعم العمود الفقري.",
    cautionTip: "تجنب الضغط المحوري العالي وركّز على إطالة أسفل الظهر والتنفس.",
  },
  legs: {
    id: "legs",
    labelFront: "الفخذ الأمامي",
    labelBack: "الأرداف والخلفية",
    readyTip: "أكبر محرّك لحرق السعرات والقوة — جاهز للسكوات والطعن بإتقان.",
    cautionTip: "أولوية الاستشفاء اليوم: مشي خفيف 15 دقيقة وإطالة للورك والفخذ.",
  },
  calves: {
    id: "calves",
    labelFront: "الساق والكاحل",
    labelBack: "البطة والوتر",
    readyTip: "ثبات ممتاز — أضف تمرين كاحل وبطة لمدة دقيقتين بعد الجلسة.",
    cautionTip: "تمدد لطيف للبطة والقدمين لتحسين تدفق الدم وتخفيف الشد.",
  },
};

const RANK_LABELS: Record<AthleteRank, string> = {
  starter: "مبتدئ يلا ستارت",
  fighter: "مقاتل مثابر",
  champion: "بطل مسار",
  elite: "نخبة الأبطال",
};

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

function AnatomicalSvg({
  selected,
  side,
  isCaution,
  onSelect,
}: {
  readonly selected: MuscleZoneId;
  readonly side: BodySide;
  readonly isCaution: boolean;
  readonly onSelect: (id: MuscleZoneId) => void;
}) {
  const cls = (id: MuscleZoneId) =>
    cx(
      styles.zonePath,
      selected === id && styles.zoneActive,
      selected === id && isCaution && styles.zoneCaution,
    );
  return (
    <svg
      viewBox="0 0 240 340"
      className={styles.bodySvg}
      role="img"
      aria-label={side === "front" ? "خريطة عضلات الجسم الأمامية التفاعلية" : "خريطة عضلات الجسم الخلفية التفاعلية"}
    >
      <circle cx="120" cy="30" r="18" className={styles.silhouette} />
      <path
        d="M108 48 L132 48 L152 64 L168 128 L156 132 L144 86 L142 158 L154 248 L148 320 L132 320 L126 232 L120 182 L114 232 L108 320 L92 320 L86 248 L98 158 L96 86 L84 132 L72 128 L88 64 Z"
        className={styles.silhouette}
      />
      <line x1="120" y1="54" x2="120" y2="176" className={styles.spineLine} />

      <g onClick={() => { onSelect("upper"); }}>
        <path d="M90 64 Q120 56 150 64 L145 96 Q120 102 95 96 Z" className={cls("upper")} />
      </g>
      <g onClick={() => { onSelect("arms"); }}>
        <path d="M86 68 L70 128 L82 132 L94 86 Z" className={cls("arms")} />
        <path d="M154 68 L170 128 L158 132 L146 86 Z" className={cls("arms")} />
      </g>
      <g onClick={() => { onSelect("core"); }}>
        <rect x="100" y="102" width="40" height="54" rx="10" className={cls("core")} />
      </g>
      <g onClick={() => { onSelect("legs"); }}>
        <path d="M97 164 L118 164 L115 242 L91 242 Z" className={cls("legs")} />
        <path d="M122 164 L143 164 L149 242 L125 242 Z" className={cls("legs")} />
      </g>
      <g onClick={() => { onSelect("calves"); }}>
        <path d="M92 250 L113 250 L108 312 L94 312 Z" className={cls("calves")} />
        <path d="M127 250 L148 250 L146 312 L132 312 Z" className={cls("calves")} />
      </g>
    </svg>
  );
}

function StageTopBar({
  rank,
  side,
  onSide,
}: {
  readonly rank: AthleteRank;
  readonly side: BodySide;
  readonly onSide: (next: BodySide) => void;
}) {
  return (
    <div className={styles.topBar}>
      <span className={styles.rankBadge}>التوأم الرقمي · {RANK_LABELS[rank]}</span>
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

/**
 * خريطة التوأم الرقمي التفاعلية خفيفة الوزن (SVG متجه خالص < 3KB بلا صور مقصوصة):
 * تتيح للمشترك لمس أي مجموعة عضلية (أمامي/خلفي) ومعرفة جاهزيتها وتوصيتها اليومية فورًا.
 */
export function InteractiveTwinStage({
  todaySetsCount,
  recoveryBand,
  hasTodayCheckIn,
  rank,
  sessionTitle,
}: {
  readonly todaySetsCount: number;
  readonly recoveryBand: RecoveryBand;
  readonly hasTodayCheckIn: boolean;
  readonly rank: AthleteRank;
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
      <div className={styles.gridBg} aria-hidden="true" />
      <StageTopBar rank={rank} side={side} onSide={setSide} />
      <div className={styles.bodyWrap}>
        <AnatomicalSvg selected={selected} side={side} isCaution={isCaution} onSelect={setSelected} />
      </div>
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
