import { Icon } from "@/components/ui/icon";
import Image from "next/image";
import styles from "./bento-today-dashboard.module.css";

const RING_RADIUS = 30;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const PERCENT_MAX = 100;

function GoalProgressRing({ pct }: { readonly pct: number }) {
  const safePct = Math.max(0, Math.min(PERCENT_MAX, Math.round(pct)));
  const offset = RING_CIRCUMFERENCE * (1 - safePct / PERCENT_MAX);
  return (
    <div className={styles.ringWrap} aria-label={`${String(safePct)}% من الجلسات`}>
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
        <span>من الجلسات</span>
      </div>
    </div>
  );
}

function TrainingHeadline() {
  return (
    <div className={styles.wideCopy}>
      <span>
        <Icon name="chip" />
        مدعوم بالذكاء الاصطناعي
      </span>
      <strong>
        تدريب أذكى
        <br />
        <em>نتائج أسرع</em>
      </strong>
      <p>
        تصحيح حركتك، متابعة تقدمك،
        <br /> وتحليل أدائك.
      </p>
    </div>
  );
}

function Greeting({ displayName, isF }: { readonly displayName: string; readonly isF: boolean }) {
  return (
    <div className={styles.greetBlock}>
      <span className={styles.avatarBadge} aria-hidden="true">
        {displayName.charAt(0)}
      </span>
      <div>
        <div className={styles.greetTitle} aria-hidden="true">
          مرحباً {displayName} 👋
        </div>
        <p className={styles.greetSub}>
          {isF
            ? "مستمرة في رحلتكِ.. أداء رائع هذا الأسبوع!"
            : "مستمر في رحلتك.. أداء رائع هذا الأسبوع!"}
        </p>
      </div>
    </div>
  );
}

export function HeroWelcomeBanner({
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
  const heroImg = isF ? "/online/twin-female-front.jpg" : "/online/member-athlete.png";
  return (
    <section className={styles.heroBanner} aria-label="ملخص رحلتك">
      <TrainingHeadline />
      <div className={styles.heroCopyCol}>
        <Greeting displayName={displayName} isF={isF} />
        <div className={styles.goalDarkPill}>
          <span className={styles.goalIcon}>
            <Icon name="dumbbell" />
          </span>
          <div className={styles.goalText}>
            <span className={styles.goalKicker}>هدفك الحالي</span>
            <strong className={styles.goalName}>{goalLabel}</strong>
            <span className={styles.goalWeek}>
              الأسبوع {currentWeek} من {totalWeeks}
            </span>
          </div>
          <GoalProgressRing pct={pct} />
        </div>
      </div>
      <div className={styles.heroAthleteFrame}>
        <Image
          src={heroImg}
          alt=""
          width={600}
          height={380}
          className={styles.heroAthleteImg}
          priority
        />
      </div>
    </section>
  );
}
