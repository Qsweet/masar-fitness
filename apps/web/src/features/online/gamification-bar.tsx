import type { AthleteRank, BadgeId } from "@masar/domain";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { HydrationTracker } from "./hydration-tracker";
import styles from "./gamification-bar.module.css";

const WATER_GOAL = 8;
const PROTEIN_GOAL = 140;
const FULL_PERCENT = 100;

const RANK_NAMES: Record<AthleteRank, string> = {
  starter: "مبتدئ يلا ستارت",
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

/** شريط التحفيز التفاعلي: سلسلة الالتزام + الرتبة الرياضية + الشارات + عداد الماء والبروتين الفوري. */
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
      <HydrationTracker
        initialWater={hydration.waterCups}
        initialProtein={hydration.proteinGrams}
        waterGoal={waterGoal}
        proteinGoal={proteinGoal}
      />
    </section>
  );
}
