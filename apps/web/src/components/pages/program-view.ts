import { PROGRAM_IDS, type ProgramId } from "@masar/domain";
import {
  PROGRAM_SETTING_IDS,
  serviceView,
  type ProgramSources,
  type ServiceView,
} from "@/components/home/services-view";
import { PROGRAM_ROUTES } from "@/config/routes";
import { localizedText } from "@/content/site/club-links";

const PROGRAMS_PREFIX = "/programs/";

/** برنامج من مقطع رابطه (‎personal-training‎)، أو undefined لمقطع غير معروف. */
export function programFromSlug(slug: string): ProgramId | undefined {
  return PROGRAM_IDS.find((id) => PROGRAM_ROUTES[id] === `${PROGRAMS_PREFIX}${slug}`);
}

/** صفحة برنامج جاهزة للعرض: بطاقته، ونقاط «ماذا يشمل» الظاهرة غير المعلَّقة، والبرامج الأخرى. */
export interface ProgramPageView extends ServiceView {
  readonly points: readonly string[];
  readonly others: readonly ServiceView[];
}

export function programPageView(id: ProgramId, sources: ProgramSources): ProgramPageView {
  const program = sources.settings[PROGRAM_SETTING_IDS[id]];
  return {
    ...serviceView(id, sources),
    points: program.points
      .filter((point) => point.visible && !point.pending)
      .map((point) => localizedText(point.text, sources.locale))
      .filter((text) => text !== ""),
    others: PROGRAM_IDS.filter((other) => other !== id).map((other) => serviceView(other, sources)),
  };
}
