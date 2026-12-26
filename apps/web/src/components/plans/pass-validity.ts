import {
  addDays,
  formatPlainDate,
  membershipPeriod,
  plainDateInZone,
  type MembershipStartRule,
} from "@masar/domain";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { formatDate } from "@/i18n/dates";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";

/**
 * آخر يوم صالح للتذكرة، يُقال قبل الدفع (القرار 174): بقاعدة «من يوم الدفع» تنتهي تذكرة اليوم منتصف ليل يوم
 * الشراء نفسه. يُحسب بمدة الاشتراك نفسها (`membershipPeriod`) وبتقويم النادي. بقاعدة «من أول زيارة» أو
 * بلا قاعدة محسومة لا يُعرف آخر يوم عند الشراء، فلا يُكتب شيء.
 */
export function passValidityText(
  pass: { readonly paidDays: number; readonly startRule: MembershipStartRule | null },
  locale: Locale,
  now: Date,
): string | undefined {
  if (pass.startRule !== "on_payment") {
    return undefined;
  }
  const { passValidDay, passValidDays } = defaultDictionary(locale).memberships;
  if (pass.paidDays === 1) {
    return passValidDay;
  }
  const { endsOn } = membershipPeriod(plainDateInZone(now, CLUB_TIME_ZONE), 0, 0, 0, pass.paidDays);
  return fill(passValidDays, { date: formatDate(formatPlainDate(addDays(endsOn, -1)), locale) });
}
