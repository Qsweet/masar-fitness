import "server-only";
import { computeGamification, type GamificationSummary } from "@masar/domain";
import { getDb } from "../db";
import { riyadhDay } from "./twin";
import { revealText, supportCasePurpose } from "./vault";

const MAX_CASES = 10;

export interface HydrationSnapshot {
  readonly waterCups: number;
  readonly proteinGrams: number;
}

export interface SupportCaseItem {
  readonly id: string;
  readonly question: string;
  readonly status: string;
  readonly answer: string | null;
  readonly createdOn: string;
}

export interface EngagementSnapshot {
  readonly gamification: GamificationSummary;
  readonly hydration: HydrationSnapshot;
  readonly cases: readonly SupportCaseItem[];
}

/**
 * يقرأ بيانات الالتزام اليومية (الترطيب، الجولات، الجاهزية، الجلسات، وحالات المدرب)
 * ويحسب السلسلة والنقاط والشارات عبر `@masar/domain`.
 */
export async function readEngagementSnapshot(
  orderId: string,
  completedSessions: number,
): Promise<EngagementSnapshot> {
  const todayIso = riyadhDay();
  const db = getDb();

  const [hydrationRow, readinessRows, setRows, activityRows, caseRows] = await Promise.all([
    db.digitalHydration.findUnique({
      where: { orderId_recordedOn: { orderId, recordedOn: todayIso } },
    }),
    db.digitalReadiness.findMany({ where: { orderId }, select: { recordedOn: true } }),
    db.digitalWorkoutSet.findMany({ where: { orderId }, select: { completedAt: true } }),
    db.digitalActivity.findMany({ where: { orderId }, select: { startedAt: true } }),
    db.digitalSupportCase.findMany({
      where: { orderId },
      orderBy: { createdAt: "desc" },
      take: MAX_CASES,
    }),
  ]);

  const activeDays = [
    ...readinessRows.map((r) => r.recordedOn),
    ...setRows.map((s) => riyadhDay(s.completedAt)),
    ...activityRows.map((a) => riyadhDay(a.startedAt)),
  ];

  const hydration: HydrationSnapshot = {
    waterCups: hydrationRow?.waterCups ?? 0,
    proteinGrams: hydrationRow?.proteinGrams ?? 0,
  };

  const gamification = computeGamification({
    activeDays,
    todayIso,
    completedSessions,
    loggedSets: setRows.length,
    hasReadiness: readinessRows.length > 0,
    waterCupsToday: hydration.waterCups,
  });

  const casePurpose = supportCasePurpose(orderId);
  return {
    gamification,
    hydration,
    cases: caseRows.map((row) => ({
      id: row.id,
      question: revealText(row.question, casePurpose),
      status: row.status,
      answer: row.answer === null ? null : revealText(row.answer, casePurpose),
      createdOn: riyadhDay(row.createdAt),
    })),
  };
}
