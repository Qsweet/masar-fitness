import type { AthleteRank, BadgeId } from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { updateHydrationAction } from "@/server/online/engagement-actions";
import styles from "./gamification-bar.module.css";

const WATER_GOAL = 8;
const PROTEIN_GOAL = 140;
const FULL_PERCENT = 100;

const RANK_NAMES: Record<AthleteRank, string> = {
  starter: "مبتدئ عَزْم",
  fighter: "مقاتل مثابر",
  champion: "بطل مسار",
  elite: "نخبة الأبطال",
};

const BADGE_NAMES: Record<BadgeId, string> = {
  first_step: "أول خطوة",
  streak_3: "سلسلة 3 أيام",
  streak_7: "التزام أسبوعي",
  set_logger: "مسجّل الجولات",
  twin_active: "توأم نشط",
  hydrated: "ارتواء كامل",
};

function MetricTracker({
  label,
  value,
  goal,
  unit,
  field,
  step,
  addLabel,
}: {
  readonly label: string;
  readonly value: number;
  readonly goal: number;
  readonly unit: string;
  readonly field: "waterDelta" | "proteinDelta";
  readonly step: number;
  readonly addLabel: string;
}) {
  return (
    <div className={styles.trackerBox}>
      <div className={styles.trackerHead}>
        <span>{label}</span>
        <span dir="ltr">
          {value} / {goal}
          {unit}
        </span>
      </div>
      <progress className={styles.meter} max={goal} value={Math.min(goal, value)} />
      <div className={styles.trackerBtns}>
        <form action={updateHydrationAction}>
          <input type="hidden" name={field} value={String(step)} />
          <input type="hidden" name="returnTo" value="/online/today" />
          <button type="submit" className={styles.stepBtn}>
            {addLabel}
          </button>
        </form>
        <form action={updateHydrationAction}>
          <input type="hidden" name={field} value={String(-step)} />
          <input type="hidden" name="returnTo" value="/online/today" />
          <button type="submit" className={styles.stepBtn}>
            -{step}
          </button>
        </form>
      </div>
    </div>
  );
}

const WATER_STEP = 1;
const PROTEIN_STEP = 25;

function HydrationBox({
  waterCups,
  proteinGrams,
  waterGoal,
  proteinGoal,
}: {
  readonly waterCups: number;
  readonly proteinGrams: number;
  readonly waterGoal: number;
  readonly proteinGoal: number;
}) {
  return (
    <div className={styles.card}>
      <p className={styles.rankTitle}>الترطيب والبروتين اليوم</p>
      <div className={styles.hydrationRow}>
        <MetricTracker
          label="أكواب الماء"
          value={waterCups}
          goal={waterGoal}
          unit=""
          field="waterDelta"
          step={WATER_STEP}
          addLabel="+1 كوب ماء"
        />
        <MetricTracker
          label="البروتين اليومي (جم)"
          value={proteinGrams}
          goal={proteinGoal}
          unit="g"
          field="proteinDelta"
          step={PROTEIN_STEP}
          addLabel="+25 جم بروتين"
        />
      </div>
    </div>
  );
}

/** شريط التحفيز التفاعلي: سلسلة الالتزام + الرتبة الرياضية + الشارات + عداد الماء والبروتين. */
export function GamificationBar({
  snapshot,
  waterGoal = WATER_GOAL,
  proteinGoal = PROTEIN_GOAL,
}: {
  readonly snapshot: EngagementSnapshot;
  readonly waterGoal?: number | undefined;
  readonly proteinGoal?: number | undefined;
}) {
  const { gamification, hydration } = snapshot;
  return (
    <section className={styles.bar} aria-label="تقدمك والتحفيز اليومي">
      <div className={styles.card}>
        <div className={styles.topRow}>
          <div>
            <h2 className={styles.rankTitle}>{RANK_NAMES[gamification.rank]}</h2>
            <p className={styles.xpMeta}>
              {gamification.xp} نقطة خبرة (XP) · {gamification.nextRankPercent}% نحو الرتبة التالية
            </p>
          </div>
          <span className={styles.streakPill}>
            <Icon name="flame" />
            <span>سلسلة {gamification.streakDays} يوم</span>
          </span>
        </div>
        <progress
          className={styles.meter}
          max={FULL_PERCENT}
          value={gamification.nextRankPercent}
          aria-label="التقدم نحو الرتبة التالية"
        />
        <ul className={styles.badges}>
          {gamification.badges.map((badge) => (
            <li key={badge.id} className={cx(styles.badge, badge.unlocked && styles.badgeUnlocked)}>
              <Icon name={badge.unlocked ? "award" : "lock"} />
              <span>{BADGE_NAMES[badge.id]}</span>
            </li>
          ))}
        </ul>
      </div>
      <HydrationBox
        waterCups={hydration.waterCups}
        proteinGrams={hydration.proteinGrams}
        waterGoal={waterGoal}
        proteinGoal={proteinGoal}
      />
    </section>
  );
}
