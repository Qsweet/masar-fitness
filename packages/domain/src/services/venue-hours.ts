/**
 * متى تُقدَّم حصة فئة (القرار 174): داخل نافذة حصص الفئة اليومية، وداخل ساعات المرفق المنشورة في إعداد
 * `club.hours` ليومها (المسبح للسباحة، والنادي لغيرها)، ومنها الفترات الخاصة وفترة «مغلق».
 */
import { activeHours, type DaySlot, type HoursSetting } from "../content/settings/defs/hours";
import { MINUTES_PER_DAY, SERVICE_TIME_ZONE } from "./club-time";
import { covers, slotAnchors, type MinuteWindow, type SlotAnchor } from "./minute-window";
import type { ServiceCategory } from "./offer";

const MINUTES_PER_HOUR = 60;
const FRIDAY = 5;

/**
 * قرار المالك (2026-12-26): تعليم السباحة مع مدرب 13:00-22:00، وبقية المدربين 08:00-01:00 بتوقيت الرياض.
 * الساعة 25 هي 01:00 من اليوم التالي. المصدر الوحيد لهذه الساعات في الكود؛ صف `service_lesson_windows`
 * للنادي يغلبها.
 */
const SWIM_LESSON_HOURS = { from: 13, to: 22 } as const;
const COACH_HOURS = { from: 8, to: 25 } as const;

function hoursWindow(hours: { readonly from: number; readonly to: number }): MinuteWindow {
  return { startMinute: hours.from * MINUTES_PER_HOUR, endMinute: hours.to * MINUTES_PER_HOUR };
}

export const OWNER_LESSON_WINDOWS: Readonly<Record<ServiceCategory, MinuteWindow>> = {
  swimming: hoursWindow(SWIM_LESSON_HOURS),
  personal_training: hoursWindow(COACH_HOURS),
  rehab: hoursWindow(COACH_HOURS),
};

export type LessonWindows = Readonly<Record<ServiceCategory, MinuteWindow>>;

const TIME = /^(\d{2}):(\d{2})$/;

function minuteOf(time: string): number | null {
  const match = TIME.exec(time);
  return match === null ? null : Number(match[1]) * MINUTES_PER_HOUR + Number(match[2]);
}

/** ساعات يوم من الإعداد نافذةً بالدقائق. الإغلاق قبل الافتتاح أو معه يعني بعد منتصف الليل. null = بلا وقت. */
function dayWindow(slot: DaySlot): MinuteWindow | null {
  const opens = minuteOf(slot.opens);
  const closes = minuteOf(slot.closes);
  if (opens === null || closes === null) {
    return null;
  }
  return { startMinute: opens, endMinute: closes > opens ? closes : closes + MINUTES_PER_DAY };
}

function facilityWindow(
  hours: HoursSetting,
  category: ServiceCategory,
  anchor: SlotAnchor,
): MinuteWindow | null {
  const active = activeHours(hours, anchor.date);
  if (active.special?.closed === true) {
    return null;
  }
  const area = category === "swimming" ? active.pool : active.gym;
  return dayWindow(anchor.weekday === FRIDAY ? area.fri : area.satThu);
}

export interface VenueRules {
  readonly facilityHours: HoursSetting;
  readonly lessonWindows: LessonWindows;
}

export interface VenueSlot {
  readonly category: ServiceCategory;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** هل الموعد كله داخل نافذة حصص فئته وساعات مرفقها المنشورة، في قراءة واحدة ليوم واحد؟ */
export function isWithinVenueHours(
  slot: VenueSlot,
  rules: VenueRules,
  timeZone: string = SERVICE_TIME_ZONE,
): boolean {
  const lessons = rules.lessonWindows[slot.category];
  return slotAnchors(slot, timeZone).some((anchor) => {
    const facility = facilityWindow(rules.facilityHours, slot.category, anchor);
    return facility !== null && covers(facility, anchor) && covers(lessons, anchor);
  });
}
