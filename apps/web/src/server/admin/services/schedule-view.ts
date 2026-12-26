import { maskSaudiMobile, SERVICE_TIME_ZONE } from "@masar/domain";
import type { AdminSlot } from "@masar/db";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { clubDay } from "./time-fields";

type ScheduleText = AdminDictionary["serviceDesk"]["schedule"];

const VISIBLE_PHONE_DIGITS = 4;

const CLOCK = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: SERVICE_TIME_ZONE,
});

/** ساعة الموعد وحدها («4:30 م»). */
export function clockText(instant: Date): string {
  return CLOCK.format(instant);
}

export function slotTime(slot: Pick<AdminSlot, "startsAt">): string {
  return formatDateTime(slot.startsAt, SERVICE_TIME_ZONE);
}

export function seatsText(slot: AdminSlot, text: ScheduleText): string {
  return fill(text.seats, {
    booked: formatNumber(slot.bookedCount),
    capacity: formatNumber(slot.capacity),
  });
}

export function isFull(slot: AdminSlot): boolean {
  return slot.bookedCount >= slot.capacity;
}

/** مواعيد كل يوم من أيام الأسبوع بترتيبها. */
export function slotsByDay(
  days: readonly string[],
  slots: readonly AdminSlot[],
): readonly { readonly day: string; readonly slots: readonly AdminSlot[] }[] {
  return days.map((day) => ({
    day,
    slots: slots.filter((slot) => clubDay(slot.startsAt) === day),
  }));
}

/** الجوال مقنّعًا: يكفي الموظف ليميّز العميل، وكشفه من صفحة الطلب بصلاحيته. */
export function maskedPhone(phoneE164: string): string {
  return maskSaudiMobile(phoneE164, VISIBLE_PHONE_DIGITS);
}
