import { FACILITY_ANCHORS } from "@/components/home/facilities";
import { PROGRAM_ROUTES, ROUTES } from "@/config/routes";
import type { RecommendationTarget } from "./recommendation";
import type { TopicId } from "./topics";

const PATHS = {
  weights: `${ROUTES.facilities}#${FACILITY_ANCHORS.weights}`,
  water: `${ROUTES.facilities}#${FACILITY_ANCHORS.water}`,
  recovery: `${ROUTES.facilities}#${FACILITY_ANCHORS.recovery}`,
  personalTraining: PROGRAM_ROUTES.personalTraining,
  swimming: PROGRAM_ROUTES.swimming,
  location: ROUTES.location,
  trial: ROUTES.trial,
} as const;

export type ClubLinkId = keyof typeof PATHS;

/** موضوع «أونلاين» قراؤه رجال ونساء يتمرنون في البيت: لا يُرسلون إلى نادٍ للرجال. */
const BY_TOPIC: Readonly<Record<TopicId, readonly ClubLinkId[]>> = {
  choosing: ["weights", "water", "location", "trial"],
  training: ["weights", "personalTraining", "trial"],
  swimming: ["water", "swimming", "location"],
  recovery: ["recovery", "location", "trial"],
  nutrition: ["personalTraining", "weights", "trial"],
  online: [],
};

/** صفحات النادي الأقرب لموضوع المقال، بلا البرنامج الذي توصي به بطاقة المقال نفسها. */
export function clubLinks(
  topic: TopicId,
  target: RecommendationTarget,
): readonly { readonly id: ClubLinkId; readonly path: string }[] {
  return BY_TOPIC[topic].filter((id) => id !== target.kind).map((id) => ({ id, path: PATHS[id] }));
}
