import { PROGRAM_IDS, type ProgramId } from "@masar/domain";
import {
  PROGRAM_SETTING_IDS,
  serviceView,
  type ProgramSources,
  type ServiceView,
} from "@/components/home/services-view";
import { PROGRAM_ROUTES } from "@/config/routes";
import { CLUB_FACTS } from "@/config/club-facts";
import type { FaqEntry } from "@/components/home/faq";
import { addressLine, localizedText } from "@/content/site/club-links";
import { fill } from "@/i18n/fill";

const PROGRAMS_PREFIX = "/programs/";

/** برنامج من مقطع رابطه (‎personal-training‎)، أو undefined لمقطع غير معروف. */
export function programFromSlug(slug: string): ProgramId | undefined {
  return PROGRAM_IDS.find((id) => PROGRAM_ROUTES[id] === `${PROGRAMS_PREFIX}${slug}`);
}

/** صفحة برنامج جاهزة للعرض: بطاقته، ونقاط «ماذا يشمل» الظاهرة غير المعلَّقة، وأسئلته. */
export interface ProgramPageView extends ServiceView {
  readonly points: readonly string[];
  readonly questions: readonly FaqEntry[];
}

/** أسئلة البرنامج من الحقائق المؤكدة وحدها: سؤاله، ثم لمن هو وأين. السعر في بطاقة الحجز. */
function programQuestions(id: ProgramId, { dictionary, settings, locale }: ProgramSources) {
  const { programs } = dictionary;
  const values = {
    age: String(CLUB_FACTS.minimumAge),
    ...CLUB_FACTS.poolDepthMeters,
    address: addressLine(settings["club.contact"], locale),
  };
  return [programs.faq[id], ...programs.faqShared].map(({ question, answer }) => ({
    question,
    answer: fill(answer, values),
  }));
}

export function programPageView(id: ProgramId, sources: ProgramSources): ProgramPageView {
  const program = sources.settings[PROGRAM_SETTING_IDS[id]];
  return {
    ...serviceView(id, sources),
    points: program.points
      .filter((point) => point.visible && !point.pending)
      .map((point) => localizedText(point.text, sources.locale))
      .filter((text) => text !== ""),
    questions: programQuestions(id, sources),
  };
}
