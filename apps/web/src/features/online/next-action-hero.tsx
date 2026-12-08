import Link from "next/link";
import type { AthleteRank, CoachingBrief } from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { online as t } from "@/i18n/dictionaries/online-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { activityAction } from "@/server/online/portal-actions";
import type { DigitalTwinSnapshot } from "@/server/online/twin";
import type { Portal } from "./member";
import styles from "./next-action-hero.module.css";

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

function PrimaryAction({
  hasSurvey,
  blocked,
  started,
  active,
  isF,
}: {
  readonly hasSurvey: boolean;
  readonly blocked: boolean;
  readonly started: boolean;
  readonly active: Portal["active"];
  readonly isF: boolean;
}) {
  if (!hasSurvey) {
    return (
      <Link href="/online/survey" className={styles.bigCta}>
        <span>{isF ? "خصّصي برنامجكِ أولاً (دقيقتان)" : "خصّص برنامجك أولاً (دقيقتان)"}</span>
      </Link>
    );
  }
  if (blocked) {
    return (
      <Link href="/online/plan" className={styles.bigCta}>
        <span>مراجعة الخطة مع المدرب</span>
      </Link>
    );
  }
  if (!active) {
    return (
      <Link href="/online/week" className={styles.bigCta}>
        <span>{isF ? "شاهدي إنجازكِ الأسبوعي" : "شاهد إنجازك الأسبوعي"}</span>
      </Link>
    );
  }
  return (
    <form action={activityAction}>
      <input type="hidden" name="key" value={active.key} />
      <button type="submit" className={styles.bigCta}>
        <span>
          {started
            ? isF ? "أكملي تمرين اليوم الآن" : "أكمل تمرين اليوم الآن"
            : isF ? "ابدئي تمرين اليوم الآن" : "ابدأ تمرين اليوم الآن"}
        </span>
      </button>
    </form>
  );
}

interface QuickStep {
  readonly num: string;
  readonly label: string;
  readonly href: string;
  readonly done: boolean;
  readonly active: boolean;
}

function QuickStepsRow({ steps }: { readonly steps: readonly QuickStep[] }) {
  return (
    <ol className={styles.stepsRow} aria-label="خطواتك الثلاث اليوم">
      {steps.map((step) => (
        <li key={step.num}>
          <Link
            href={step.href}
            className={cx(
              styles.stepItem,
              step.done && styles.stepDone,
              step.active && styles.stepActive,
            )}
          >
            <span>
              {step.done ? "✓" : `${step.num}.`} {step.label}
            </span>
            <span className={styles.stepBadge}>
              {step.done ? "مكتمل" : step.active ? "الآن" : "←"}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function buildQuickSteps({
  hasSurvey,
  hasActive,
  todaySetsCount,
  hasHydration,
  completed,
  totalSessions,
}: {
  readonly hasSurvey: boolean;
  readonly hasActive: boolean;
  readonly todaySetsCount: number;
  readonly hasHydration: boolean;
  readonly completed: number;
  readonly totalSessions: number;
}): readonly QuickStep[] {
  return [
    {
      num: "1",
      label: "التمرين اليومي",
      href: hasActive ? "/online/workout" : "/online/week",
      done: todaySetsCount > 0,
      active: hasSurvey && todaySetsCount === 0,
    },
    {
      num: "2",
      label: "وجباتك والمقاضي",
      href: "/online/plan",
      done: hasHydration,
      active: todaySetsCount > 0,
    },
    {
      num: "3",
      label: `تقدمك (${String(completed)}/${String(totalSessions)})`,
      href: "/online/week",
      done: completed >= totalSessions && totalSessions > 0,
      active: false,
    },
  ];
}

function profileModeBadge(meta: Portal["meta"]): string | null {
  if (meta.gender === "female" && meta.femaleStage === "pregnant") return "وضع الحمل الآمن";
  if (meta.gender === "female" && meta.femaleStage === "postpartum_nursing") return "وضع ما بعد الولادة والرضاعة";
  if (meta.ageBracket === "46_plus") return "حماية مفاصل +46";
  if (meta.dailyActivity === "desk") return "وضع العمل المكتبي";
  return null;
}

function MissionTopBar({
  targetRpe,
  streakDays,
  rank,
  isF,
  modeBadge,
  recoveryLabel,
}: {
  readonly targetRpe: string;
  readonly streakDays: number;
  readonly rank: AthleteRank;
  readonly isF: boolean;
  readonly modeBadge: string | null;
  readonly recoveryLabel: string;
}) {
  const rankLabel = (isF ? FEMALE_RANKS : MALE_RANKS)[rank];
  return (
    <div className={styles.topBar}>
      <span className={styles.kicker}>
        <Icon name="spark" />
        <span>{isF ? "خطوتكِ الآن" : "خطوتك الآن"} · {targetRpe}</span>
      </span>
      <div className={styles.quickStats}>
        {modeBadge !== null && <span className={styles.statPill}>{modeBadge}</span>}
        <span className={styles.statPill}>
          <Icon name="flame" />
          <span>سلسلة {streakDays} يوم</span>
        </span>
        <span className={styles.statPill}>
          <Icon name="award" />
          <span>{rankLabel}</span>
        </span>
        <span className={styles.statPill}>
          <span>{recoveryLabel}</span>
        </span>
      </div>
    </div>
  );
}

function missionCopy(
  blocked: boolean,
  hasSurvey: boolean,
  active: Portal["active"],
  brief: CoachingBrief,
): { readonly headline: string; readonly coachNote: string; readonly topTargetRpe: string } {
  if (blocked) {
    return {
      headline: "سلامتك أولاً — بانتظار مراجعة المدرب قبل بدء التمرين",
      coachNote: "سجّلنا ملاحظة السلامة في ملفك؛ تواصل مع المدرب مباشرة من صفحة الخطة لتعديل التمارين بما يناسبك.",
      topTargetRpe: "مراجعة السلامة",
    };
  }
  const headline = !hasSurvey
    ? "الخطوة الأولى: خصّص برنامجك الرياضي والغذائي"
    : active
      ? `تمرينك اليوم: ${active.title} (${String(active.minutes)} دقيقة)`
      : t.completeAll;
  return { headline, coachNote: brief.volumeNote, topTargetRpe: brief.targetRpe };
}

/**
 * بطاقة "خطوتك الآن" في أعلى شاشة اليوم: توجّه المشترك فوراً لمهمة واحدة واضحة بلا أي تشتيت.
 */
export function NextActionHero({
  portal,
  twin,
  engagement,
  brief,
  blocked,
  started,
  completed,
}: {
  readonly portal: Portal;
  readonly twin: DigitalTwinSnapshot;
  readonly engagement: EngagementSnapshot;
  readonly brief: CoachingBrief;
  readonly blocked: boolean;
  readonly started: boolean;
  readonly completed: number;
}) {
  const { enrollment, program, active, meta } = portal;
  const isF = meta.gender === "female";
  const modeBadge = profileModeBadge(meta);
  const hasSurvey = enrollment.surveyCompletedAt !== null;
  const { headline, coachNote, topTargetRpe } = missionCopy(blocked, hasSurvey, active, brief);
  const recoveryLabel = twin.hasTodayCheckIn
    ? `التعافي ${String(twin.metrics.recoveryScore)}%`
    : "بانتظار فحص اليوم";
  const quickFlow = buildQuickSteps({
    hasSurvey,
    hasActive: active !== undefined,
    todaySetsCount: twin.todaySetsCount,
    hasHydration: engagement.hydration.waterCups > 0 || engagement.hydration.proteinGrams > 0,
    completed,
    totalSessions: program.sessions.length,
  });

  return (
    <section id="today-mission" className={styles.mission} aria-labelledby="mission-heading">
      <MissionTopBar
        targetRpe={topTargetRpe}
        streakDays={engagement.gamification.streakDays}
        rank={engagement.gamification.rank}
        isF={isF}
        modeBadge={modeBadge}
        recoveryLabel={recoveryLabel}
      />
      <div className={styles.bodyRow}>
        <div className={styles.heading}>
          <h1 id="mission-heading" className={styles.title}>{headline}</h1>
          <p className={styles.coachTip}>{coachNote}</p>
        </div>
        <div className={styles.ctaGroup}>
          <PrimaryAction hasSurvey={hasSurvey} blocked={blocked} started={started} active={active} isF={isF} />
        </div>
      </div>

      <QuickStepsRow steps={quickFlow} />
    </section>
  );
}
