import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { nutritionText } from "@/i18n/dictionaries/nutrition-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { BentoChatPanel } from "./bento-chat-panel";
import { BentoCountdownBar } from "./bento-countdown-bar";
import {
  JourneyAndNutritionRow,
  QuickActionTileBar,
  QuickStatsStrip,
} from "./bento-dashboard-extras";
import { HealthGateCard } from "./health-gate-card";
import { HeroWelcomeBanner } from "./bento-hero";
import { MetricsSplitRow } from "./bento-metrics";
import type { Portal } from "./member";
import type { MemberNutrition } from "./member-nutrition";
import { computeJourneyProgress } from "./online-display";
import styles from "./bento-today-dashboard.module.css";

const PERCENT_MAX = 100;
const DAYS_PER_WEEK = 7;

function SessionMedia({ image }: { readonly image: string | undefined | null }) {
  return (
    <Link href="/online/workout" className={styles.mediaBox} aria-label="فتح تمرين اليوم">
      <Image
        src={image ?? "/online/member-row.png"}
        alt=""
        width={640}
        height={360}
        className={styles.mediaImg}
      />
      <span className={styles.playBadge} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 18 18">
          <path fill="currentColor" d="M3 1v16l13-8Z" />
        </svg>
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
  completed,
  portal,
  started,
  isF,
}: {
  readonly portal: Portal;
  readonly completed: number;
  readonly started: boolean;
  readonly isF: boolean;
}) {
  const active = portal.active;
  const finished =
    portal.program.sessions.length > 0 && completed === portal.program.sessions.length;
  const phases = active?.blocks.map((b) => b.title) ?? [];
  const titleText = active
    ? active.title
    : finished
      ? "أتممت جلسات البرنامج بنجاح ✓"
      : "برنامجك قيد التجهيز";
  const ctaLabel = workoutLabel(started, isF);
  return (
    <section className={cx(styles.whiteCard, styles.program)} aria-label="برنامج اليوم">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Icon name="calendar" />
          برنامج اليوم
        </h2>
        {active && <span className={styles.durationPill}>{active.minutes} دقيقة</span>}
      </div>
      <strong className={styles.sessionTitle}>{titleText}</strong>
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
            <Icon name="play" />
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
  { href: "/online/workout", icon: "dumbbell", title: "التمارين", sub: "برامج مصممة لهدفك" },
  { href: "#member-coach", icon: "headset", title: "المتابعة", sub: "دعم من مدربك باستمرار" },
  {
    href: "/online/scan",
    icon: "chip",
    title: "الذكاء الاصطناعي",
    sub: "تحليل 33 نقطة ونبض rPPG",
  },
  { href: "/online/plan", icon: "bowl", title: "التغذية", sub: "خطة غذائية ومقاضي جاهزة" },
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

function MemberServices() {
  return (
    <>
      <section className={cx(styles.whiteCard, styles.analysisCard)}>
        <h2 className={styles.cardTitle}>
          <Icon name="chip" />
          الذكاء الاصطناعي
        </h2>
        <div>
          <span className={styles.bot} aria-hidden="true" />
          <p>تابع حركة جسمك واحصل على توصيات لتمرينك.</p>
        </div>
        <Link className={styles.softLinkBtn} href="/online/scan">
          عرض التوصيات ←
        </Link>
      </section>
      <section className={cx(styles.whiteCard, styles.coachCard)}>
        <h2 className={styles.cardTitle}>
          <Icon name="headset" />
          متابعة المدرب
        </h2>
        <a href="#member-coach">
          <Icon name="user" />
          <span>
            مدربك الشخصي<small>تواصل مع المختص</small>
          </span>
          <Icon name="chat" />
        </a>
      </section>
    </>
  );
}

interface DashboardProps {
  readonly weights: readonly number[];
  readonly portal: Portal;
  readonly engagement: EngagementSnapshot;
  readonly started: boolean;
  readonly completed: number;
  readonly nutrition: MemberNutrition;
}
function DashboardHeader({
  portal,
  engagement,
  completed,
  displayName,
  isF,
  totalSessions,
  pct,
}: DashboardProps & { displayName: string; isF: boolean; totalSessions: number; pct: number }) {
  const journey = computeJourneyProgress(portal.enrollment);
  const totalWeeks = Math.max(1, Math.ceil(journey.total / DAYS_PER_WEEK));
  const currentWeek = Math.max(
    1,
    Math.min(totalWeeks, Math.ceil(journey.currentDay / DAYS_PER_WEEK)),
  );

  const { goal } = portal.answers;
  const goalLabel = typeof goal === "string" ? goal : nutritionText.goalUnset;
  // جلسة لم تثبت بريدها تجدّد من حسابها: هناك تطلب رابط الدخول أولًا
  const renewHref = portal.enrollment.sessionByEmail
    ? `/online?gender=${isF ? "female" : "male"}#subscribe`
    : "/online/account";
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
        labels={{ renew: periodText.renew, renewAgain: periodText.renewAgain }}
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
  const { clearance } = portal;
  const isF = portal.meta.gender === "female";
  const displayName =
    /\S+/.exec(portal.enrollment.order.customerName)?.[0] ?? (isF ? "بطلة" : "بطل");
  const totalSessions = portal.program.sessions.length;
  const pct = totalSessions > 0 ? Math.round((completed / totalSessions) * PERCENT_MAX) : 0;
  const hasScan =
    portal.meta.bodyScanLatest !== undefined || portal.meta.bodyScanBaseline !== undefined;

  return (
    <div id="today-summary" className={styles.dashboard}>
      {/* العنوان الوحيد بكل عرض: التحيتان المرئيتان نسختان تتبادلان الظهور بحسب العرض، فلا تُقرآن مرة ثانية */}
      <h1 className="sr-only">مرحباً {displayName}</h1>
      <div className={styles.identity}>
        <span>{displayName.charAt(0)}</span>
        <div>
          <b aria-hidden="true">مرحباً {displayName}</b>
          <small>استمر.. أنت قريب من هدفك</small>
        </div>
      </div>
      <DashboardHeader {...props} {...{ displayName, isF, totalSessions, pct }} />
      <QuickActionTileBar />
      <div className={styles.bentoGrid}>
        <div className={styles.mainStack}>
          {clearance === "cleared" ? (
            <TodayProgramCard completed={completed} portal={portal} started={started} isF={isF} />
          ) : (
            <HealthGateCard clearance={clearance} />
          )}
          <MetricsSplitRow
            weights={props.weights}
            portal={portal}
            engagement={engagement}
            completed={completed}
            totalSessions={totalSessions}
            pct={pct}
          />
          {clearance === "cleared" && (
            <JourneyAndNutritionRow
              hasScan={hasScan}
              completed={completed}
              totalSessions={totalSessions}
              proteinGrams={engagement.hydration.proteinGrams}
              waterCups={engagement.hydration.waterCups}
              nutrition={nutrition}
            />
          )}
        </div>
        <MemberServices />
        <BentoChatPanel memberName={displayName} cases={engagement.cases} />
      </div>
      <PillarsNav />
    </div>
  );
}
