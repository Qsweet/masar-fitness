import {
  parseAgeBracket,
  parseDailyActivity,
  parseFemaleStage,
  parseOnlineGender,
  parseOnlineGoalId,
  type AgeBracket,
  type DailyActivity,
  type FemaleStage,
  type OnlineGender,
  type OnlineGoalId,
} from "@masar/domain";
import { cookies } from "next/headers";

export const ONLINE_GENDER_COOKIE = "masar_online_gender";

export interface OnlinePresetQuery {
  readonly gender: OnlineGender;
  readonly goalId?: OnlineGoalId | undefined;
  readonly weightKg?: number | undefined;
  readonly days?: number | undefined;
  readonly ageBracket?: AgeBracket | undefined;
  readonly dailyActivity?: DailyActivity | undefined;
  readonly femaleStage: FemaleStage;
}

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

/**
 * يقرأ جنس الزائر من رابط الصفحة (`?gender=female|male`) أو من كوكي `masar_online_gender`
 * لضمان عرض الهوية المناسبة فورًا من الخادم بدون وميض (Zero-FOUC SSR).
 */
export async function resolveVisitorGender(
  search: Readonly<Record<string, string | string[] | undefined>>,
): Promise<OnlineGender> {
  const fromQuery = firstParam(search.gender);
  if (fromQuery === "female" || fromQuery === "male") return fromQuery;
  const jar = await cookies();
  const fromCookie = jar.get(ONLINE_GENDER_COOKIE)?.value;
  return parseOnlineGender(fromCookie);
}

/** يقرأ تفضيلات المختبر الممرَّرة عبر الرابط إلى صفحة الدفع (`/online/program/[slug]`). */
export async function resolveCheckoutPreset(
  search: Readonly<Record<string, string | string[] | undefined>>,
): Promise<OnlinePresetQuery> {
  const gender = await resolveVisitorGender(search);
  const rawWeight = Number(firstParam(search.weight));
  const rawDays = Number(firstParam(search.days));
  return {
    gender,
    goalId: parseOnlineGoalId(firstParam(search.goal)),
    weightKg: Number.isFinite(rawWeight) && rawWeight > 0 ? Math.round(rawWeight) : undefined,
    days: Number.isFinite(rawDays) && rawDays > 0 ? Math.round(rawDays) : undefined,
    ageBracket: parseAgeBracket(firstParam(search.age)),
    dailyActivity: parseDailyActivity(firstParam(search.activity)),
    femaleStage: gender === "female" ? parseFemaleStage(firstParam(search.stage)) : "standard",
  };
}
