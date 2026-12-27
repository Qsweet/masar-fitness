import {
  addDays,
  formatPlainDate,
  membershipPeriod,
  plainDateInZone,
  type MembershipStartRule,
} from "@masar/domain";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { formatDate } from "@/i18n/dates";
import { countText } from "@/i18n/count";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill, unbreakable } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";

interface DatedPass {
  readonly paidDays: number;
  readonly startRule: MembershipStartRule | null;
}

/** آخر يوم صالح لمن يشتري الآن، بتقويم النادي وبمدة الاشتراك نفسها. */
function lastDayText(paidDays: number, locale: Locale, now: Date): string {
  const { endsOn } = membershipPeriod(plainDateInZone(now, CLUB_TIME_ZONE), 0, 0, 0, paidDays);
  return formatDate(formatPlainDate(addDays(endsOn, -1)), locale);
}

/**
 * الصلاحية مختصرة على التذكرة نفسها: «7 أيام، آخرها 2 يناير 2027». العدد ومعدوده، والتاريخ كله، لا
 * ينكسران على سطرين. القاعدة نفسها: لا يُكتب شيء حين لا يُعرف آخر يوم قبل الشراء.
 */
export function passCardValidityText(
  pass: DatedPass,
  locale: Locale,
  now: Date,
): string | undefined {
  if (pass.startRule !== "on_payment") {
    return undefined;
  }
  const { plan, days } = defaultDictionary(locale);
  if (pass.paidDays === 1) {
    return plan.passCardDay;
  }
  return fill(plan.passCardDays, {
    days: unbreakable(countText(pass.paidDays, days)),
    date: unbreakable(lastDayText(pass.paidDays, locale, now)),
  });
}

/**
 * آخر يوم صالح للتذكرة، يُقال قبل الدفع (القرار 174): بقاعدة «من يوم الدفع» تنتهي تذكرة اليوم منتصف ليل يوم
 * الشراء نفسه. يُحسب بمدة الاشتراك نفسها (`membershipPeriod`) وبتقويم النادي. بقاعدة «من أول زيارة» أو
 * بلا قاعدة محسومة لا يُعرف آخر يوم عند الشراء، فلا يُكتب شيء.
 */
export function passValidityText(pass: DatedPass, locale: Locale, now: Date): string | undefined {
  if (pass.startRule !== "on_payment") {
    return undefined;
  }
  const { passValidDay, passValidDays } = defaultDictionary(locale).plan;
  if (pass.paidDays === 1) {
    return passValidDay;
  }
  return fill(passValidDays, { date: lastDayText(pass.paidDays, locale, now) });
}
