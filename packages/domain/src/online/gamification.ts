export type BadgeId =
  | "first_step"
  | "streak_3"
  | "streak_7"
  | "set_logger"
  | "twin_active"
  | "hydrated";

export interface GamificationBadge {
  readonly id: BadgeId;
  readonly unlocked: boolean;
}

export type AthleteRank = "starter" | "fighter" | "champion" | "elite";

export interface GamificationInput {
  /** تواريخ الأيام النشطة بصيغة YYYY-MM-DD (من الجلسات أو الجولات أو الجاهزية) */
  readonly activeDays: readonly string[];
  readonly todayIso: string;
  readonly completedSessions: number;
  readonly loggedSets: number;
  readonly hasReadiness: boolean;
  readonly waterCupsToday: number;
}

export interface GamificationSummary {
  readonly streakDays: number;
  readonly xp: number;
  readonly rank: AthleteRank;
  readonly nextRankPercent: number;
  readonly badges: readonly GamificationBadge[];
}

const MS_PER_DAY = 86_400_000;
const XP_PER_SESSION = 120;
const XP_PER_SET = 15;
const XP_PER_STREAK_DAY = 40;
const XP_READINESS_BONUS = 50;

const RANK_FIGHTER_XP = 250;
const RANK_CHAMPION_XP = 700;
const RANK_ELITE_XP = 1500;
const FULL_PERCENT = 100;

const STREAK_3_TARGET = 3;
const STREAK_7_TARGET = 7;
const HYDRATION_BADGE_CUPS = 8;

function shiftIsoDay(iso: string, deltaDays: number): string {
  const base = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(base)) return iso;
  return new Date(base + deltaDays * MS_PER_DAY).toISOString().slice(0, "YYYY-MM-DD".length);
}

function computeStreak(activeDays: readonly string[], todayIso: string): number {
  const set = new Set(activeDays);
  let cursor = set.has(todayIso) ? todayIso : shiftIsoDay(todayIso, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = shiftIsoDay(cursor, -1);
  }
  return streak;
}

function classifyRank(xp: number): { rank: AthleteRank; nextRankPercent: number } {
  if (xp >= RANK_ELITE_XP) {
    return { rank: "elite", nextRankPercent: FULL_PERCENT };
  }
  if (xp >= RANK_CHAMPION_XP) {
    const pct = Math.round(
      ((xp - RANK_CHAMPION_XP) / (RANK_ELITE_XP - RANK_CHAMPION_XP)) * FULL_PERCENT,
    );
    return { rank: "champion", nextRankPercent: pct };
  }
  if (xp >= RANK_FIGHTER_XP) {
    const pct = Math.round(
      ((xp - RANK_FIGHTER_XP) / (RANK_CHAMPION_XP - RANK_FIGHTER_XP)) * FULL_PERCENT,
    );
    return { rank: "fighter", nextRankPercent: pct };
  }
  return { rank: "starter", nextRankPercent: Math.round((xp / RANK_FIGHTER_XP) * FULL_PERCENT) };
}

/**
 * يحسب سلسلة الالتزام (Streak) ونقاط الخبرة والرتبة الرياضية والشارات المفتوحة
 * لتحفيز المشترك يوميًا داخل منصة يلا ستارت.
 */
export function computeGamification(input: GamificationInput): GamificationSummary {
  const streakDays = computeStreak(input.activeDays, input.todayIso);
  const xp =
    input.completedSessions * XP_PER_SESSION +
    input.loggedSets * XP_PER_SET +
    streakDays * XP_PER_STREAK_DAY +
    (input.hasReadiness ? XP_READINESS_BONUS : 0);

  const { rank, nextRankPercent } = classifyRank(xp);

  const badges: GamificationBadge[] = [
    { id: "first_step", unlocked: input.completedSessions >= 1 || input.loggedSets >= 1 },
    { id: "streak_3", unlocked: streakDays >= STREAK_3_TARGET },
    { id: "streak_7", unlocked: streakDays >= STREAK_7_TARGET },
    { id: "set_logger", unlocked: input.loggedSets >= STREAK_3_TARGET },
    { id: "twin_active", unlocked: input.hasReadiness },
    { id: "hydrated", unlocked: input.waterCupsToday >= HYDRATION_BADGE_CUPS },
  ];

  return { streakDays, xp, rank, nextRankPercent, badges };
}

/** يجمع مكوّنات الوجبات المختارة في قائمة تسوّق أسبوعية منظّمة بلا تكرار. */
export function buildShoppingList(
  meals: readonly { readonly ingredients: readonly string[] }[],
): readonly { readonly item: string; readonly count: number }[] {
  const counts = new Map<string, number>();
  for (const meal of meals) {
    for (const raw of meal.ingredients) {
      const cleaned = raw.trim();
      if (cleaned === "") continue;
      counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([item, count]) => ({ item, count }))
    .sort((a, b) => b.count - a.count || a.item.localeCompare(b.item, "ar"));
}
