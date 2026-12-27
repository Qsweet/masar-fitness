import "server-only";
import { parseTrialDays, type SettingValues } from "@masar/domain";
import { readPublished } from "../../content/published";
import { siteSettings } from "../../content/settings";
import { onlineEnabled, onlinePreview } from "../config";

/** شروط التجربة كما نشرها المالك. */
export interface TrialTerms {
  readonly days: number;
  readonly mealsOpen: boolean;
}

export function toTrialTerms(settings: SettingValues): TrialTerms | null {
  if (!onlineEnabled() || onlinePreview()) return null;
  const { enabled, days: value, meals } = settings["yalla.trial"];
  const days = enabled ? parseTrialDays(value) : null;
  return days === null ? null : { days, mealsOpen: meals };
}

/** المنشور وحده: حارس كل إجراء وكل كتابة. null: التجربة مغلقة، فلا أثر لها ومساراتها 404. */
export async function trialTerms(): Promise<TrialTerms | null> {
  return toTrialTerms(siteSettings((await readPublished()).settings));
}

/** لعامل البريد: «مطفأة» بلا إصدار مقروء عطل قراءة لا قرار مالك، فلا تُلغى به رسالة. */
export async function trialTermsForMail(): Promise<TrialTerms | null> {
  const { releaseId, settings } = await readPublished();
  if (releaseId === null) throw new Error("published content is unavailable");
  return toTrialTerms(siteSettings(settings));
}
