import type { CustomerService, CustomerServiceBooking, EntitlementSlot } from "@masar/db";
import { freeSessionsOf, SERVICE_TIME_ZONE } from "@masar/domain";
import {
  bookingHref,
  bookingProblem,
  parseBookingProblem,
  type BookingProblem,
} from "@/config/service-booking";
import { countText } from "@/i18n/count";
import { formatDateTime } from "@/i18n/dates";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import type { MyServices } from "@/server/services/my-services";
import { packageText, serviceUnit } from "./package-view";
import {
  backOf,
  dateOf,
  pickerView,
  whenOf,
  type BookingContext,
  type PickerView,
} from "./picker-view";

export type { BookingContext } from "./picker-view";

export interface ConfirmView {
  readonly slotId: string;
  readonly day: string;
  readonly line: string;
  readonly backHref: string;
}

export interface BookedView {
  readonly key: string;
  readonly when: string;
  readonly coach: string;
  readonly status: string | null;
}

export interface ServiceView {
  readonly id: string;
  readonly name: string;
  readonly reference: string;
  readonly allowance: { readonly label: string; readonly value: string };
  /** ما اشتُري مفصّلًا حين فيه مجاني، وإلا null: الإجمالي في الرصيد يكفي. */
  readonly bought: string | null;
  readonly until: string | null;
  /** حالة الباقة حين لا حجز عليها، أو تنبيه التعويض. */
  readonly state: string | null;
  readonly upcoming: readonly BookedView[];
  readonly past: readonly BookedView[];
  readonly picker: PickerView | null;
  readonly confirm: ConfirmView | null;
  /** يفتح مواعيد هذه الخدمة حين تتعدد الخدمات. */
  readonly openHref: string | null;
}

function bookedView(booking: CustomerServiceBooking, past: boolean, locale: Locale): BookedView {
  const { booking: text } = defaultDictionary(locale).serviceSales;
  const { day, time } = whenOf(booking.startsAt, locale);
  return {
    key: booking.id,
    when: fill(text.dayTime, { day, time }),
    coach: fill(text.withCoach, { coach: booking.coach[locale] }),
    status: past ? text.status[booking.status] : null,
  };
}

/** الموعد المطلوب تأكيده، ما دام يُحجز لحظة العرض. */
function confirmView(
  serviceId: string,
  slots: readonly EntitlementSlot[],
  { locale, path, query }: BookingContext,
): ConfirmView | null {
  const slot = slots.find((item) => item.id === query.slot && item.refusal === null);
  if (slot === undefined) {
    return null;
  }
  const { booking: text } = defaultDictionary(locale).serviceSales;
  const day = dateOf(slot);
  return {
    slotId: slot.id,
    day,
    line: fill(text.confirm.line, {
      ...whenOf(slot.startsAt, locale),
      coach: slot.coach[locale],
    }),
    backHref: bookingHref(path, { ...backOf(serviceId, slots, query), day }),
  };
}

/** ما يوقف الحجز على الحق كله، لا على موعد بعينه. */
const WHOLE_REASONS = ["booking.payment_under_review", "booking.no_sessions_left"];

function wholeRefusal(slots: readonly EntitlementSlot[]): BookingProblem | null {
  const reason = slots[0]?.refusal ?? null;
  return reason !== null &&
    WHOLE_REASONS.includes(reason) &&
    slots.every((slot) => slot.refusal === reason)
    ? bookingProblem(reason)
    : null;
}

interface Standing {
  readonly text: string | null;
  readonly bookable: boolean;
}

function standingOf(
  service: CustomerService,
  slots: readonly EntitlementSlot[] | null,
  { locale, now }: BookingContext,
): Standing {
  const { booking: text } = defaultDictionary(locale).serviceSales;
  if (service.state !== "active") {
    const { expired, closed } = text.state;
    return { text: service.state === "expired" ? expired : closed, bookable: false };
  }
  if (service.sessionsRemaining === 0) {
    return { text: serviceUnit(service.category, locale).allBooked, bookable: false };
  }
  const refusal = wholeRefusal(slots ?? []);
  if (refusal !== null) {
    return { text: text.problems[refusal], bookable: false };
  }
  if (slots?.length === 0) {
    return { text: text.state.noSlots, bookable: false };
  }
  const extended = service.paidUntil !== null && now.getTime() >= service.paidUntil.getTime();
  return { text: extended ? text.state.makeup : null, bookable: true };
}

function allowanceOf(service: CustomerService, locale: Locale): ServiceView["allowance"] {
  const { booking: text, weekDays } = defaultDictionary(locale).serviceSales;
  return service.package.kind === "sessions"
    ? {
        label: serviceUnit(service.category, locale).remaining,
        value: fill(text.ofTotal, {
          left: String(service.sessionsRemaining ?? 0),
          total: String(service.sessionsTotal ?? 0),
        }),
      }
    : { label: text.weekly, value: countText(service.package.daysPerWeek, weekDays) };
}

function serviceView(
  service: CustomerService,
  open: MyServices["open"],
  context: BookingContext,
): ServiceView {
  const { locale, path } = context;
  const { booking: text } = defaultDictionary(locale).serviceSales;
  const slots = open?.id === service.id ? open.slots : null;
  const standing = standingOf(service, slots, context);
  const usable = standing.bookable ? slots : null;
  const until = service.validUntil;
  return {
    id: service.id,
    name: service.name[locale],
    reference: service.reference,
    allowance: allowanceOf(service, locale),
    bought: freeSessionsOf(service.package) > 0 ? packageText(service, locale) : null,
    until:
      until === null
        ? null
        : fill(text.riyadh, { date: formatDateTime(until, SERVICE_TIME_ZONE, locale) }),
    state: standing.text,
    upcoming: service.upcoming.map((booking) => bookedView(booking, false, locale)),
    past: service.past.map((booking) => bookedView(booking, true, locale)),
    picker: usable === null ? null : pickerView(service, usable, context),
    confirm: usable === null ? null : confirmView(service.id, usable, context),
    openHref:
      standing.bookable && slots === null ? bookingHref(path, { service: service.id }) : null,
  };
}

export interface BookingResultView {
  readonly kind: "done" | "problem";
  readonly text: string;
}

/** نتيجة آخر ضغطة: حجز موجود فعلًا في القائمة، أو سبب من القائمة المغلقة، أو موعد لم يعد يُحجز. */
function resultOf(
  { services, open }: MyServices,
  { query, locale }: BookingContext,
): BookingResultView | null {
  const { booking: text } = defaultDictionary(locale).serviceSales;
  const booked = services
    .flatMap((service) => service.upcoming)
    .find((booking) => booking.id === query.booked);
  if (booked !== undefined) {
    const values = { ...whenOf(booked.startsAt, locale), coach: booked.coach[locale] };
    return { kind: "done", text: fill(text.done, values) };
  }
  const problem = parseBookingProblem(query.problem);
  if (problem !== null) {
    return { kind: "problem", text: text.problems[problem] };
  }
  if (query.slot === undefined || open === null) {
    return null;
  }
  const slot = open.slots.find((item) => item.id === query.slot);
  const refusal = slot === undefined ? "booking.slot_not_found" : slot.refusal;
  return refusal === null
    ? null
    : { kind: "problem", text: text.problems[bookingProblem(refusal)] };
}

export interface ServicesView {
  /** عنوان القسم بكلمة الخدمة في صفحة الطلب: طلب واحد وخدمة واحدة. */
  readonly title: string;
  readonly result: BookingResultView | null;
  readonly services: readonly ServiceView[];
}

export function toServicesView(data: MyServices, context: BookingContext): ServicesView {
  const category = data.services[0]?.category ?? "swimming";
  return {
    title: serviceUnit(category, context.locale).title,
    result: resultOf(data, context),
    services: data.services.map((service) => serviceView(service, data.open, context)),
  };
}
