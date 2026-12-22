import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { BentoChatPanel } from "./bento-chat-panel";
import { BentoCountdownBar } from "./bento-countdown-bar";
import {
  JourneyAndNutritionRow,
  QuickActionTileBar,
  QuickStatsStrip,
} from "./bento-dashboard-extras";
import { HeroWelcomeBanner } from "./bento-hero";
import { MetricsSplitRow } from "./bento-metrics";
import type { Portal } from "./member";
import { computeJourneyProgress, type resolveAdaptiveMemberGoals } from "./online-display";
import styles from "./bento-today-dashboard.module.css";

const PERCENT_MAX = 100;
const DAYS_PER_WEEK = 7;

const GOAL_TITLES: Readonly<Record<string, string>> = {
  fat_loss: "حرق الدهون",
  muscle: "بناء العضلات",
  strength: "القوة واللياقة",
  recovery: "الاستشفاء والمرونة",
};

function SessionMedia({ image }: { readonly image: string | undefined | null }) {
  return (
    <Link href="/online/workout" className={styles.mediaBox} aria-label="فتح تمرين اليوم">
      <Image
        src={image ?? "/online/masar-studio.webp"}
        alt=""
        width={640}
        height={360}
        className={styles.mediaImg}
      />
      <span className={styles.playBadge} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 18 18"><path fill="currentColor" d="M3 1v16l13-8Z" /></svg>
      </span>
    </Link>
  );
}
function workoutLabel(started: boolean, isF: boolean) {
  return started
    ? isF
      ? "كمّلي التمرين الآن"
      : "كمّل التمرين الآن"
    : isF
      ? "ابدئي التمرين الآن"
      : "ابدأ التمرين الآن";
}
function TodayProgramCard({
  portal,
  started,
  isF,
}: {
  readonly portal: Portal;
  readonly started: boolean;
  readonly isF: boolean;
}) {
  const active = portal.active;
  const hasSessions = portal.program.sessions.length > 0;
  const phases = active?.blocks.map((b) => b.title) ?? [];
  const titleText = active
    ? `برنامج اليوم: ${active.title}`
    : hasSessions
      ? "أتممت جلسات البرنامج بنجاح ✓"
      : "برنامجك قيد التجهيز";
  const ctaLabel = workoutLabel(started, isF);
  return (
    <section className={styles.whiteCard} aria-label="برنامج اليوم">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>{titleText}</h2>
        {active && <span className={styles.durationPill}>{active.minutes} دقيقة</span>}
      </div>
      {active ? (
        <>
          <div className={styles.programSplit}>
            <ul className={styles.phaseList}>
              {phases.map((phase, idx) => (
                <li key={phase + String(idx)}>
                  <span
                    className={cx(styles.phaseDot, idx === 0 && started && styles.phaseDotCurrent)}
                    aria-hidden="true"
                  />
                  <span>{phase}</span>
                </li>
              ))}
            </ul>
            <SessionMedia image={active.imageUrl} />
          </div>
          <Link href="/online/workout" className={styles.primaryLimeCta}>
            <span>{ctaLabel}</span>
          </Link>
        </>
      ) : (
        <Link className={styles.softLinkBtn} href="/online/week">
          عرض تقاريري
        </Link>
      )}
    </section>
  );
}

const PILLARS: readonly {
  readonly href: string;
  readonly icon: IconName;
  readonly title: string;
  readonly sub: string;
}[] = [
  { href: "/online/workout", icon: "flame", title: "التمارين", sub: "برامج مصممة لهدفك" },
  { href: "/online/plan", icon: "check", title: "المتابعة", sub: "دعم من مدربك باستمرار" },
  {
    href: "/online/scan",
    icon: "spark",
    title: "الذكاء الاصطناعي",
    sub: "تحليل 33 نقطة ونبض rPPG",
  },
  { href: "/online/plan", icon: "award", title: "التغذية", sub: "خطة غذائية ومقاضي جاهزة" },
];

function PillarsNav() {
  return (
    <nav className={styles.pillarsStrip} aria-label="أقسام يلا ستارت">
      {PILLARS.map((item) => (
        <Link key={item.title} href={item.href} className={styles.pillarCard}>
          <span className={styles.pillarIcon} aria-hidden="true">
            <Icon name={item.icon} />
          </span>
          <div>
            <strong>{item.title}</strong>
            <span>{item.sub}</span>
          </div>
        </Link>
      ))}
    </nav>
  );
}

interface DashboardProps {
  readonly portal: Portal;
  readonly engagement: EngagementSnapshot;
  readonly started: boolean;
  readonly completed: number;
  readonly nutrition: ReturnType<typeof resolveAdaptiveMemberGoals>;
}
function DashboardHeader({
  portal,
  nutrition,
  engagement,
  completed,
  displayName,
  isF,
  totalSessions,
  pct,
}: DashboardProps & { displayName: string; isF: boolean; totalSessions: number; pct: number }) {
  const journey = computeJourneyProgress(
    portal.enrollment.grantedAt,
    portal.enrollment.expiresAt,
    portal.enrollment.offer.accessDays,
  );
  const totalWeeks = Math.max(1, Math.ceil(journey.total / DAYS_PER_WEEK));
  const currentWeek = Math.max(
    1,
    Math.min(totalWeeks, Math.ceil(journey.currentDay / DAYS_PER_WEEK)),
  );

  const goalLabel = GOAL_TITLES[nutrition.goalId] ?? "اللياقة";
  const renewHref = `/online?gender=${nutrition.gender}#subscribe`;
  return (
    <>
      <BentoCountdownBar
        plan={portal.enrollment.item.nameAr}
        day={journey.currentDay}
        total={journey.total}
        isF={isF}
        expiresAtIso={
          portal.enrollment.expiresAt ? portal.enrollment.expiresAt.toISOString() : null
        }
        renewHref={renewHref}
      />
      <HeroWelcomeBanner
        displayName={displayName}
        isF={isF}
        goalLabel={goalLabel}
        currentWeek={currentWeek}
        totalWeeks={totalWeeks}
        pct={pct}
      />
      <QuickStatsStrip
        goalLabel={goalLabel}
        currentDay={journey.currentDay}
        totalDays={journey.total}
        completed={completed}
        totalSessions={totalSessions}
        waterCups={engagement.hydration.waterCups}
        pct={pct}
      />
    </>
  );
}
export function BentoTodayDashboard(props: DashboardProps) {
  const { portal, nutrition, engagement, completed, started } = props;
  const isF = nutrition.gender === "female";
  const displayName = isF ? "بطلة يلا ستارت" : "بطل يلا ستارت";
  const totalSessions = portal.program.sessions.length;
  const pct = totalSessions > 0 ? Math.round((completed / totalSessions) * PERCENT_MAX) : 0;
  const hasScan =
    portal.meta.bodyScanLatest !== undefined || portal.meta.bodyScanBaseline !== undefined;

  return (
    <div className={styles.dashboard}>
      <DashboardHeader {...props} {...{ displayName, isF, totalSessions, pct }} />
      <QuickActionTileBar />
      <div className={styles.bentoGrid}>
        <div className={styles.mainStack}>
          <TodayProgramCard portal={portal} started={started} isF={isF} />
          <MetricsSplitRow
            portal={portal}
            engagement={engagement}
            completed={completed}
            totalSessions={totalSessions}
            pct={pct}
          />
          <JourneyAndNutritionRow
            hasScan={hasScan}
            completed={completed}
            totalSessions={totalSessions}
            proteinGrams={engagement.hydration.proteinGrams}
            proteinTarget={nutrition.proteinGrams}
            waterCups={engagement.hydration.waterCups}
            waterTarget={nutrition.waterCups}
          />
        </div>
        <BentoChatPanel memberName={displayName} cases={engagement.cases} />
      </div>
      <PillarsNav />
    </div>
  );
}
