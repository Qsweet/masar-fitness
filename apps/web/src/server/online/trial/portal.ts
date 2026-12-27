import "server-only";
import { redirect } from "next/navigation";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { chooseMeals, programSchema } from "@/features/online/model";
import { getDb } from "../../db";
import { readHealthGate } from "../health-gate";
import { readMemberProfile } from "../profile-reader";
import { requireOpenTrial, type TrialAccess } from "./session";

/**
 * ما تفتحه التجربة: أول تمارين البرنامج بعدد أيامها، وبوابة السلامة نفسها التي تحكم المشترك (القرار 142). الوجبة
 * المختارة لكل موعد وحدها: البدائل من بقية البرنامج.
 */
export function readTrial({ trial, terms }: TrialAccess) {
  const { id, profile, surveyCompletedAt, activity, days } = trial;
  const program = programSchema.parse(trial.offer.content);
  const completed = new Set(
    activity.filter((row) => row.completedAt !== null).map((row) => row.activityKey),
  );
  const sessions = program.sessions.slice(0, days);
  const gate = readHealthGate({ orderId: id, profile, surveyCompletedAt });
  const { answers, meta } = readMemberProfile(id, profile);
  const mealsShown = terms.mealsOpen && gate.clearance === "cleared" && gate.foodCleared;
  return {
    trial,
    ...gate,
    answers,
    meta,
    sessions: sessions.map((session) => ({ ...session, completed: completed.has(session.key) })),
    locked: program.sessions.slice(days).map(({ key, title }) => ({ key, title })),
    active: sessions.find((session) => !completed.has(session.key)),
    mealsIncluded: terms.mealsOpen,
    hasMeals: program.meals.length > 0,
    meals: mealsShown
      ? chooseMeals(program.meals, answers, false).map((choice) => ({
          ...choice,
          alternatives: [],
        }))
      : [],
  };
}

export type TrialPortal = ReturnType<typeof readTrial>;
export type TrialTraining = TrialPortal & {
  readonly active: NonNullable<TrialPortal["active"]>;
};

/** حارس كل ما يعرض تمرينًا أو يسجّله: تجربة قائمة، وبوابة السلامة مفتوحة، وتمرين باقٍ. */
export async function requireTrialTraining(): Promise<TrialTraining> {
  const portal = readTrial(await requireOpenTrial());
  const { active } = portal;
  if (portal.clearance !== "cleared" || active === undefined) redirect(YALLA_TRIAL_PATH);
  return { ...portal, active };
}

export function readTrialSets(trialId: string, activityKey: string) {
  return getDb().digitalTrialSet.findMany({
    where: { trialId, activityKey },
    orderBy: [{ blockIndex: "asc" }, { setNumber: "asc" }],
    select: { blockIndex: true, setNumber: true, reps: true, weightTenths: true, rpe: true },
  });
}
