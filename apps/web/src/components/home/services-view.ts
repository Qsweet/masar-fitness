import { PROGRAM_IDS, type ProgramId, type SettingValues } from "@masar/domain";
import { PROGRAM_ROUTES } from "@/config/routes";
import { localizedText, whatsappUrl } from "@/content/site/club-links";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { moneyParts, type MoneyParts } from "@/i18n/format";
import { localizedPath, type Locale } from "@/i18n/locales";
import type { ProgramPrices } from "@/server/services/offerings";

/**
 * بطاقة برنامج جاهزة للعرض: الاسم من القاموس، والوصف والتنبيه من إعداد البرنامج في اللوحة
 * (`program.*`)، والسعر من باقاته المعروضة للبيع. برنامج بلا باقات سعره عند التواصل (القرار 99).
 */
export interface ServiceView {
  readonly id: ProgramId;
  readonly name: string;
  readonly line: string;
  readonly note: string;
  /** صفحة البرنامج */
  readonly href: string;
  /** واتساب برسالة تسمّي البرنامج */
  readonly askHref: string;
}

/** أقل باقة للبرنامج، و`single` حين لا باقة له غيرها فلا يُقال «تبدأ من». */
export interface ServicePrice {
  readonly parts: MoneyParts;
  readonly single: boolean;
}

export interface ServiceCardView extends ServiceView {
  readonly price: ServicePrice | null;
}

function servicePrice(prices: ProgramPrices[ProgramId], locale: Locale): ServicePrice | null {
  const lowest = [...(prices ?? [])].sort((a, b) => a.amountMinor - b.amountMinor)[0];
  return lowest === undefined
    ? null
    : { parts: moneyParts(lowest, locale), single: prices?.length === 1 };
}

export const PROGRAM_SETTING_IDS = {
  personalTraining: "program.personalTraining",
  rehab: "program.rehab",
  swimming: "program.swimming",
} as const satisfies Record<ProgramId, keyof SettingValues>;

export interface ProgramSources {
  readonly dictionary: Dictionary;
  readonly settings: SettingValues;
  readonly locale: Locale;
}

export function serviceView(id: ProgramId, sources: ProgramSources): ServiceView {
  const { dictionary, settings, locale } = sources;
  const { services } = dictionary;
  const program = settings[PROGRAM_SETTING_IDS[id]];
  const { name } = services.items[id];
  return {
    id,
    name,
    line: localizedText(program.summary, locale),
    note: localizedText(program.note, locale),
    href: localizedPath(locale, PROGRAM_ROUTES[id]),
    askHref: whatsappUrl(
      settings["club.contact"],
      fill(services.whatsappMessage, { service: name }),
    ),
  };
}

export function serviceViews(
  sources: ProgramSources,
  prices: ProgramPrices = {},
): ServiceCardView[] {
  return PROGRAM_IDS.map((id) => ({
    ...serviceView(id, sources),
    price: servicePrice(prices[id], sources.locale),
  }));
}
