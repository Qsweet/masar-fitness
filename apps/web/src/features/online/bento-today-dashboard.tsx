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
import type { Portal } from "./member";
import { computeJourneyProgress, resolveAdaptiveMemberGoals } from "./online-display";
import styles from "./bento-today-dashboard.module.css";

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const PERCENT_MAX = 100;
const DAYS_PER_WEEK = 7;

const GOAL_TITLES: Readonly<Record<string, string>> = {
  fat_loss: "حرق الدهون",
  muscle: "بناء العضلات",
  strength: "القوة واللياقة",
  recovery: "الاستشفاء والمرونة",
};

function GoalProgressRing({ pct }: { readonly pct: number }) {
  const safePct = Math.max(0, Math.min(PERCENT_MAX, Math.round(pct)));
  const offset = RING_CIRCUMFERENCE * (1 - safePct / PERCENT_MAX);
  return (
    <div className={styles.ringWrap} aria-label={`${String(safePct)}% من هدفك`}>
      <svg className={styles.ringSvg} viewBox="0 0 72 72">
        <circle className={styles.ringTrack} cx="36" cy="36" r={RING_RADIUS} />
        {safePct > 0 && (
          <circle
            className={styles.ringProgress}
            cx="36"
            cy="36"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={offset}
          />
        )}
      </svg>
      <div className={styles.ringLabel}>
        <strong dir="ltr">{safePct}%</strong>
        <span>من هدفك</span>
      </div>
    </div>
  );
}

function HeroWelcomeBanner({
  displayName,
  isF,
  goalLabel,
  currentWeek,
  totalWeeks,
  pct,
}: {
  readonly displayName: string;
  readonly isF: boolean;
  readonly goalLabel: string;
  readonly currentWeek: number;
  readonly totalWeeks: number;
  readonly pct: number;
}) {
  const heroImg = isF ? "/online/twin-female-front.jpg" : "/online/yalla-start-lime-holo-hero.jpg";
  return (
    <section className={styles.heroBanner} aria-label="ملخص رحلتك">
      <div className={styles.heroCopyCol}>
        <div className={styles.greetBlock}>
          <span className={styles.avatarBadge} aria-hidden="true">ي</span>
          <div>
            <h1 className={styles.greetTitle}>مرحباً {displayName} 👋</h1>
            <p className={styles.greetSub}>
              {isF ? "مستمرة في رحلتكِ.. أداء رائع هذا الأسبوع!" : "مستمر في رحلتك.. أداء رائع هذا الأسبوع!"}
            </p>
          </div>
        </div>
        <div className={styles.goalDarkPill}>
          <div className={styles.goalText}>
            <span className={styles.goalKicker}>هدفك الحالي</span>
            <strong className={styles.goalName}>{goalLabel}</strong>
            <span className={styles.goalWeek}>الأسبوع {currentWeek} من {totalWeeks}</span>
          </div>
          <GoalProgressRing pct={pct} />
        </div>
      </div>
      <div className={styles.heroAthleteFrame}>
        <Image src={heroImg} alt="" width={600} height={380} className={styles.heroAthleteImg} priority />
      </div>
    </section>
  );
}

function TodayProgramCard({ portal, started, isF }: { readonly portal: Portal; readonly started: boolean; readonly isF: boolean }) {
  const active = portal.active;
  const hasSessions = portal.program.sessions.length > 0;
  const phases = active ? active.blocks.map((b) => b.title) : ["إحماء وتنشيط", "التمرين الرئيسي", "إطالة واستشفاء"];
  const titleText = active ? `برنامج اليوم: ${active.title}` : hasSessions ? "أتممت جلسات الأسبوع بنجاح ✓" : "برنامجك قيد التجهيز";
  const ctaLabel = started
    ? isF ? "كمّلي التمرين الآن ▶" : "كمّل التمرين الآن ▶"
    : isF ? "ابدئي التمرين الآن ▶" : "ابدأ التمرين الآن ▶";
  return (
    <section className={styles.whiteCard} aria-label="برنامج اليوم">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>{titleText}</h2>
        {active && <span className={styles.durationPill}>{active.minutes} دقيقة</span>}
      </div>
      <div className={styles.programSplit}>
        <ul className={styles.phaseList}>
          {phases.map((phase, idx) => (
            <li key={phase}>
              <span className={cx(styles.phaseDot, idx === 0 && started && styles.phaseDotDone)} aria-hidden="true" />
              <span>{phase}</span>
            </li>
          ))}
        </ul>
        <Link href="/online/workout" className={styles.mediaBox} aria-label="فتح تمرين اليوم">
          <Image src={active?.imageUrl ?? "/online/yalla-start-squat-twin.jpg"} alt="" width={640} height={360} className={styles.mediaImg} />
          <span className={styles.playBadge} aria-hidden="true">▶</span>
        </Link>
      </div>
      <Link href="/online/workout" className={styles.primaryLimeCta}><span>{ctaLabel}</span></Link>
    </section>
  );
}

function LimeTrendSparkline() {
  return (
    <svg className={styles.trendSvg} viewBox="0 0 240 68" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="ysTrendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a6e22e" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#a6e22e" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d="M12 52 C55 46, 95 36, 140 24 C175 15, 205 14, 228 10 L228 64 L12 64 Z" fill="url(#ysTrendFill)" />
      <path d="M12 52 C55 46, 95 36, 140 24 C175 15, 205 14, 228 10" stroke="#84cc16" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="12" cy="52" r="4" fill="#a6e22e" stroke="#ffffff" strokeWidth="2" />
      <circle cx="88" cy="38" r="4" fill="#a6e22e" stroke="#ffffff" strokeWidth="2" />
      <circle cx="158" cy="20" r="4" fill="#a6e22e" stroke="#ffffff" strokeWidth="2" />
      <circle cx="228" cy="10" r="4.5" fill="#84cc16" stroke="#ffffff" strokeWidth="2" />
    </svg>
  );
}

function MetricsSplitRow({
  portal,
  engagement,
  completed,
  totalSessions,
  pct,
}: {
  readonly portal: Portal;
  readonly engagement: EngagementSnapshot;
  readonly completed: number;
  readonly totalSessions: number;
  readonly pct: number;
}) {
  const rppg = portal.meta.lastRppgScan;
  const bodyScan = portal.meta.bodyScanLatest ?? portal.meta.bodyScanBaseline;
  return (
    <div className={styles.metricsRow}>
      <section className={styles.whiteCard} aria-label="مؤشر التقدم">
        <div className={styles.cardHead}><h2 className={styles.cardTitle}>مؤشر التقدم</h2></div>
        <div className={styles.trendBox}>
          <div className={styles.trendHead}>
            <strong className={styles.trendBig} dir="ltr">{pct}%</strong>
            <span className={styles.trendSub}>التقدم الإجمالي</span>
          </div>
          <LimeTrendSparkline />
        </div>
        <div className={styles.miniTriGrid}>
          <div className={styles.miniStatCell}><span>الجلسات</span><strong dir="ltr">{completed}/{totalSessions}</strong></div>
          <div className={styles.miniStatCell}><span>الالتزام</span><strong>{engagement.gamification.streakDays} يوم</strong></div>
          <div className={styles.miniStatCell}><span>الترطيب</span><strong dir="ltr">{engagement.hydration.waterCups} كوب</strong></div>
        </div>
        <Link href="/online/week" className={styles.softLinkBtn}>عرض التقرير الكامل ←</Link>
      </section>

      <section className={styles.whiteCard} aria-label="قياساتي">
        <div className={styles.cardHead}><h2 className={styles.cardTitle}>قياساتي</h2></div>
        <div className={styles.measureList}>
          <div className={styles.measureRow}>
            <div className={styles.measureRight}><span>الوزن</span><strong dir="ltr">{portal.meta.initialWeightKg ? `${String(portal.meta.initialWeightKg)} كجم` : "—"}</strong></div>
            <span className={styles.deltaPill}>{portal.meta.initialWeightKg ? "مسجّل ✓" : "أضف وزنك"}</span>
          </div>
          <div className={styles.measureRow}>
            <div className={styles.measureRight}><span>تقييم القوام 3D</span><strong dir="ltr">{bodyScan ? `${String(bodyScan.overallScore)}/100` : "—"}</strong></div>
            <span className={styles.deltaPill}>{bodyScan ? bodyScan.postureGradeAr : "ابدأ الفحص"}</span>
          </div>
          <div className={styles.measureRow}>
            <div className={styles.measureRight}><span>النبض والاستشفاء</span><strong dir="ltr">{rppg ? `${String(rppg.bpm)} BPM` : "—"}</strong></div>
            <span className={styles.deltaPill}>{rppg ? rppg.readinessLabelAr : "16 ثانية"}</span>
          </div>
        </div>
        <Link href="/online/week" className={styles.softLinkBtn}>عرض جميع القياسات ←</Link>
      </section>
    </div>
  );
}

const PILLARS: readonly { readonly href: string; readonly icon: IconName; readonly title: string; readonly sub: string }[] = [
  { href: "/online/workout", icon: "flame", title: "التمارين", sub: "برامج مصممة لهدفك" },
  { href: "/online/plan", icon: "check", title: "المتابعة", sub: "دعم من مدربك باستمرار" },
  { href: "/online/scan", icon: "spark", title: "الذكاء الاصطناعي", sub: "تحليل 33 نقطة ونبض rPPG" },
  { href: "/online/plan", icon: "award", title: "التغذية", sub: "خطة غذائية ومقاضي جاهزة" },
];

function PillarsNav() {
  return (
    <nav className={styles.pillarsStrip} aria-label="أقسام يلا ستارت">
      {PILLARS.map((item) => (
        <Link key={item.title} href={item.href} className={styles.pillarCard}>
          <span className={styles.pillarIcon} aria-hidden="true"><Icon name={item.icon} /></span>
          <div><strong>{item.title}</strong><span>{item.sub}</span></div>
        </Link>
      ))}
    </nav>
  );
}

export function BentoTodayDashboard({
  portal,
  engagement,
  started,
  completed,
}: {
  readonly portal: Portal;
  readonly engagement: EngagementSnapshot;
  readonly started: boolean;
  readonly completed: number;
}) {
  const nutrition = resolveAdaptiveMemberGoals({ ...portal.meta, surveyGoal: portal.answers.goal, programWaterCups: portal.program.goals?.waterCups, programProteinGrams: portal.program.goals?.proteinGrams });
  const isF = nutrition.gender === "female";
  const displayName = isF ? "بطلة يلا ستارت" : "بطل يلا ستارت";
  const journey = computeJourneyProgress(portal.enrollment.grantedAt, portal.enrollment.expiresAt, portal.enrollment.offer.accessDays);
  const totalWeeks = Math.max(1, Math.ceil(journey.total / DAYS_PER_WEEK));
  const currentWeek = Math.max(1, Math.min(totalWeeks, Math.ceil(journey.currentDay / DAYS_PER_WEEK)));
  const totalSessions = portal.program.sessions.length;
  const pct = totalSessions > 0 ? Math.round((completed / totalSessions) * PERCENT_MAX) : 0;
  const goalLabel = GOAL_TITLES[portal.meta.goalId ?? "muscle"] ?? "بناء العضلات";
  const renewHref = `/online?gender=${nutrition.gender}#subscribe`;
  const hasScan = portal.meta.bodyScanLatest !== undefined || portal.meta.bodyScanBaseline !== undefined;

  return (
    <div className={styles.dashboard}>
      <BentoCountdownBar expiresAtIso={portal.enrollment.expiresAt ? portal.enrollment.expiresAt.toISOString() : null} renewHref={renewHref} />
      <HeroWelcomeBanner displayName={displayName} isF={isF} goalLabel={goalLabel} currentWeek={currentWeek} totalWeeks={totalWeeks} pct={pct} />
      <QuickStatsStrip goalLabel={goalLabel} currentDay={journey.currentDay} totalDays={journey.total} completed={completed} totalSessions={totalSessions} waterCups={engagement.hydration.waterCups} pct={pct} />
      <QuickActionTileBar />
      <div className={styles.bentoGrid}>
        <div className={styles.mainStack}>
          <TodayProgramCard portal={portal} started={started} isF={isF} />
          <MetricsSplitRow portal={portal} engagement={engagement} completed={completed} totalSessions={totalSessions} pct={pct} />
          <JourneyAndNutritionRow hasScan={hasScan} completed={completed} totalSessions={totalSessions} proteinGrams={engagement.hydration.proteinGrams} proteinTarget={nutrition.proteinGrams} waterCups={engagement.hydration.waterCups} waterTarget={nutrition.waterCups} />
        </div>
        <BentoChatPanel memberName={displayName} cases={engagement.cases} />
      </div>
      <PillarsNav />
    </div>
  );
}
