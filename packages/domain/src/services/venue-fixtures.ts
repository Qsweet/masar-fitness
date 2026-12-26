/** قواعد مرفق للاختبارات: الساعات المنشورة اليوم في الموقع، ونوافذ المالك. ليست إعدادًا يقرؤه كود الإنتاج. */
import type { HoursSetting } from "../content/settings/defs/hours";
import { OWNER_LESSON_WINDOWS, type VenueRules } from "./venue-hours";

export const PUBLISHED_HOURS: HoursSetting = {
  gym: { satThu: { opens: "06:00", closes: "02:00" }, fri: { opens: "13:00", closes: "00:00" } },
  pool: { satThu: { opens: "08:00", closes: "23:30" }, fri: { opens: "15:00", closes: "21:00" } },
  specials: [],
};

export const VENUE: VenueRules = {
  facilityHours: PUBLISHED_HOURS,
  lessonWindows: OWNER_LESSON_WINDOWS,
};
