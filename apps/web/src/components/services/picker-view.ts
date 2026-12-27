import type { CustomerService, EntitlementSlot } from "@masar/db";
import { clubMoment, SERVICE_TIME_ZONE } from "@masar/domain";
import { bookingHref, bookingProblem, type BookingQuery } from "@/config/service-booking";
import { countText } from "@/i18n/count";
import { formatTime, formatWeekday } from "@/i18n/dates";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";

/** أين يُحجز وبأي رابط: المسار من الخادم، والمعاملات من الرابط بعد فحصها. */
export interface BookingContext {
  readonly locale: Locale;
  readonly path: string;
  readonly query: BookingQuery;
  readonly now: Date;
}

export interface SlotView {
  readonly id: string;
  readonly time: string;
  readonly coach: string;
  /** «بقي 3 مقاعد»، أو «اكتمل»، أو سبب المنع. */
  readonly note: string;
  /** null: لا يُحجز. */
  readonly href: string | null;
}

/** خيار بين خيارات (يوم أو مدرب): رابط عادي، فيعمل بلا JavaScript. */
export interface ChoiceView {
  readonly key: string;
  readonly label: string;
  readonly href: string;
  readonly current: boolean;
}

export interface PickerView {
  /** «كل المدربين» ثم المدربون؛ فارغة لمدرب واحد. */
  readonly coaches: readonly ChoiceView[];
  readonly days: readonly ChoiceView[];
  readonly dayLabel: string;
  readonly slots: readonly SlotView[];
}

export function whenOf(startsAt: Date, locale: Locale): { day: string; time: string } {
  return {
    day: formatWeekday(startsAt, SERVICE_TIME_ZONE, locale),
    time: formatTime(startsAt, SERVICE_TIME_ZONE, locale),
  };
}

export const dateOf = (slot: EntitlementSlot): string => clubMoment(slot.startsAt).date;

/** المدرب المختار ما دام له موعد: ما في الرابط لا يُصدّق وحده. */
function chosenCoach(slots: readonly EntitlementSlot[], query: BookingQuery): string | undefined {
  return slots.find((slot) => slot.coachId === query.coach)?.coachId;
}

/** معاملات الرجوع إلى القائمة: الخدمة، والمدرب إن كان مختارًا. */
export function backOf(
  service: string,
  slots: readonly EntitlementSlot[],
  query: BookingQuery,
): BookingQuery {
  const coach = chosenCoach(slots, query);
  return coach === undefined ? { service } : { service, coach };
}

/** حجزه هو على هذا الموعد يُقال صراحةً، لا «لك حجز آخر في الوقت نفسه». */
function slotNote(slot: EntitlementSlot, service: CustomerService, locale: Locale): string {
  const { booking: text, seats } = defaultDictionary(locale).serviceSales;
  if (slot.refusal === null) {
    return fill(text.seatsLeft, { seats: countText(slot.seatsLeft, seats) });
  }
  const start = slot.startsAt.getTime();
  if (service.upcoming.some((booking) => booking.startsAt.getTime() === start)) {
    return text.yours;
  }
  const problem = bookingProblem(slot.refusal);
  return problem === "slot_full" ? text.full : text.problems[problem];
}

/** مرور واحد على شهر من المواعيد: تاريخ كل موعد يُحسب مرة. */
function groupByDate(
  slots: readonly EntitlementSlot[],
): ReadonlyMap<string, readonly EntitlementSlot[]> {
  const days = new Map<string, EntitlementSlot[]>();
  for (const slot of slots) {
    const date = dateOf(slot);
    const day = days.get(date);
    if (day === undefined) {
      days.set(date, [slot]);
    } else {
      day.push(slot);
    }
  }
  return days;
}

function coachChoices(
  service: string,
  slots: readonly EntitlementSlot[],
  { locale, path, query }: BookingContext,
): readonly ChoiceView[] {
  const names = new Map(slots.map((slot) => [slot.coachId, slot.coach[locale]]));
  if (names.size < 2) {
    return [];
  }
  const chosen = chosenCoach(slots, query);
  const base = query.day === undefined ? { service } : { service, day: query.day };
  const { allCoaches } = defaultDictionary(locale).serviceSales.booking;
  return [
    { key: "all", label: allCoaches, href: bookingHref(path, base), current: chosen === undefined },
    ...[...names]
      .sort(([, a], [, b]) => a.localeCompare(b, locale))
      .map(([coach, label]) => ({
        key: coach,
        label,
        href: bookingHref(path, { ...base, coach }),
        current: coach === chosen,
      })),
  ];
}

export function pickerView(
  service: CustomerService,
  slots: readonly EntitlementSlot[],
  context: BookingContext,
): PickerView | null {
  const { locale, path, query } = context;
  const coach = chosenCoach(slots, query);
  const shown = coach === undefined ? slots : slots.filter((slot) => slot.coachId === coach);
  const firstFree = shown.find((slot) => slot.refusal === null) ?? shown[0];
  if (firstFree === undefined) {
    return null;
  }
  const days = groupByDate(shown);
  const chosen = query.day !== undefined && days.has(query.day) ? query.day : dateOf(firstFree);
  const ofDay = days.get(chosen) ?? [];
  const back = backOf(service.id, slots, query);
  return {
    coaches: coachChoices(service.id, slots, context),
    days: [...days].map(([date, [first = firstFree]]) => ({
      key: date,
      label: whenOf(first.startsAt, locale).day,
      href: bookingHref(path, { ...back, day: date }),
      current: date === chosen,
    })),
    dayLabel: whenOf((ofDay[0] ?? firstFree).startsAt, locale).day,
    slots: ofDay.map((slot) => ({
      id: slot.id,
      time: whenOf(slot.startsAt, locale).time,
      coach: slot.coach[locale],
      note: slotNote(slot, service, locale),
      href:
        slot.refusal === null ? bookingHref(path, { ...back, day: chosen, slot: slot.id }) : null,
    })),
  };
}
