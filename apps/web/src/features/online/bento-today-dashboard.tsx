import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { BentoCountdownBar } from "./bento-countdown-bar";
import type { Portal } from "./member";
import { computeJourneyProgress, resolveAdaptiveMemberGoals } from "./online-display";
import styles from "./bento-today-dashboard.module.css";

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const PERCENT_MAX = 100;
const DAYS_PER_WEEK = 7;
const MAX_CHAT_CASES = 2;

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
  return (
    <section className={styles.heroBanner} aria-label="ملخص رحلتك">
      <div className={styles.heroTopRow}>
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
    </section>
  );
}

function TodayProgramCard({ portal, started, isF }: { readonly portal: Portal; readonly started: boolean; readonly isF: boolean }) {
  const active = portal.active;
  const hasSessions = portal.program.sessions.length > 0;
  const phases = active ? active.blocks.map((b) => b.title) : ["إحماء وتنشيط", "التمرين الرئيسي", "إطالة واستشفاء"];
  const titleText = active ? `برنامج اليوم: ${active.title}` : hasSessions ? "أتممت جلسات الأسبوع بنجاح ✓" : "برنامجك قيد التجهيز";
  const ctaLabel = started
    ? isF ? "كمّلي تمرين اليوم الآن ▶" : "كمّل تمرين اليوم الآن ▶"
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
          <Image src={active?.imageUrl ?? "/online/yalla-start-squat-twin.jpg"} alt="" width={640} height={400} className={styles.mediaImg} />
          <span className={styles.playBadge} aria-hidden="true">▶</span>
        </Link>
      </div>
      <Link href="/online/workout" className={styles.primaryLimeCta}><span>{ctaLabel}</span></Link>
    </section>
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
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>مؤشر التقدم</h2>
          <strong dir="ltr">{pct}%</strong>
        </div>
        <div className={styles.statList}>
          <div className={styles.statItem}><span>الجلسات المكتملة</span><strong dir="ltr">{completed} / {totalSessions}</strong></div>
          <div className={styles.statItem}><span>سلسلة الالتزام</span><strong>{engagement.gamification.streakDays} أيام</strong></div>
          <div className={styles.statItem}><span>شرب الماء اليوم</span><strong dir="ltr">{engagement.hydration.waterCups} أكواب</strong></div>
        </div>
        <Link href="/online/week" className={styles.softLinkBtn}>عرض التقرير الكامل ←</Link>
      </section>

      <section className={styles.whiteCard} aria-label="قياساتي">
        <div className={styles.cardHead}><h2 className={styles.cardTitle}>قياساتي</h2></div>
        <div className={styles.statList}>
          <div className={styles.statItem}><span>الوزن المسجّل</span><strong dir="ltr">{portal.meta.initialWeightKg ? `${String(portal.meta.initialWeightKg)} كجم` : "—"}</strong></div>
          <div className={styles.statItem}><span>تقييم القوام (33 نقطة)</span><strong dir="ltr">{bodyScan ? `${String(bodyScan.overallScore)}/100` : "بانتظار الفحص"}</strong></div>
          <div className={styles.statItem}><span>النبض والاستشفاء</span><strong dir="ltr">{rppg ? `${String(rppg.bpm)} BPM` : "قس بالكاميرا"}</strong></div>
        </div>
        <Link href="/online/week" className={styles.softLinkBtn}>عرض جميع القياسات ←</Link>
      </section>
    </div>
  );
}

function SpecialistChatCard({ memberName, cases }: { readonly memberName: string; readonly cases: EngagementSnapshot["cases"] }) {
  const recent = cases.slice(0, MAX_CHAT_CASES);
  return (
    <aside className={styles.chatCard} aria-label="تواصل مع المختص">
      <div className={styles.chatHeader}>
        <span className={styles.chatIcon} aria-hidden="true">✓</span>
        <div>
          <strong>تواصل مع المختص</strong>
          <span>مدربك · أخصائي التغذية · الدعم الفني</span>
        </div>
      </div>
      <div className={styles.chatThread}>
        <div className={styles.bubbleCoach}>
          مرحباً {memberName} 👋 كيف كان تمرينك؟ تقدر تسألني عن أي تمرين أو بديل وجبة أو تطلب مراجعة تقييم قوامك بالكاميرا.
        </div>
        {recent.map((c) => (
          <div key={c.id} className={styles.chatThread}>
            <div className={styles.bubbleMember}>{c.question}</div>
            {c.status === "answered" && c.answer && <div className={styles.bubbleCoach}>{c.answer}</div>}
          </div>
        ))}
      </div>
      <Link href="/online/plan" className={styles.primaryLimeCta}><span>أرسل رسالة للمختص ←</span></Link>
    </aside>
  );
}

const PILLARS: readonly { readonly href: string; readonly icon: IconName; readonly title: string; readonly sub: string }[] = [
  { href: "/online/workout", icon: "flame", title: "التمارين", sub: "برامج مصممة لهدفك" },
  { href: "/online/plan", icon: "check", title: "المتابعة", sub: "دعم من مدربك باستمرار" },
  { href: "/online/scan", icon: "spark", title: "الذكاء الاصطناعي", sub: "تحليل 33 نقطة ونبض rPPG" },
  { href: "/online/plan", icon: "award", title: "التغذية", sub: "خطة غذائية ومقاضي جاهزة" },
];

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

  return (
    <div className={styles.dashboard}>
      <BentoCountdownBar expiresAtIso={portal.enrollment.expiresAt ? portal.enrollment.expiresAt.toISOString() : null} renewHref={renewHref} />
      <HeroWelcomeBanner displayName={displayName} isF={isF} goalLabel={goalLabel} currentWeek={currentWeek} totalWeeks={totalWeeks} pct={pct} />
      <div className={styles.bentoGrid}>
        <div className={styles.mainStack}>
          <TodayProgramCard portal={portal} started={started} isF={isF} />
          <MetricsSplitRow portal={portal} engagement={engagement} completed={completed} totalSessions={totalSessions} pct={pct} />
        </div>
        <SpecialistChatCard memberName={displayName} cases={engagement.cases} />
      </div>
      <nav className={styles.pillarsStrip} aria-label="أقسام يلا ستارت">
        {PILLARS.map((item) => (
          <Link key={item.title} href={item.href} className={styles.pillarCard}>
            <span className={styles.pillarIcon} aria-hidden="true"><Icon name={item.icon} /></span>
            <div><strong>{item.title}</strong><span>{item.sub}</span></div>
          </Link>
        ))}
      </nav>
    </div>
  );
}
