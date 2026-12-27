/**
 * المواعيد التلقائية من ساعات عمل المدرب (القرار 189): أي أوقات يجب أن تكون مفتوحة الآن، وما الفرق بينها وبين
 * القائم. منطق صرف: كل موعد يمر بقرار الموعد اليدوي نفسه (`decideSlot`)، فلا قاعدة ثانية للوقت.
 */
import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";
import { parseZonedDateTime } from "../zoned-time";
import type { SlotTimes } from "./admin-schedule";
import {
  SLOT_CAPACITY_MAX,
  decideSlot,
  type CoachAvailability,
  type SlotDraftFacts,
} from "./availability";
import { SERVICE_TIME_ZONE, clubMoment } from "./club-time";
import type { MinuteWindow } from "./minute-window";
import { SERVICE_OFFER_LIMITS } from "./offer";

/**
 * كم يومًا إلى الأمام تبقى المواعيد مفتوحة. العميل يحجز أيامًا أو أسابيع قليلة، وأطول باقة 150 يومًا فيتقدم الأفق
 * معها يومًا بيوم. شهر يكفي بوابة البيع (موعد شاغر واحد قبل نهاية الصلاحية)، ويبقي عدد ما يُعدَّل حين تتغير
 * الساعات صغيرًا.
 */
export const AUTO_SLOT_DAYS = 30;

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const DATE_LENGTH = 10;

export interface AutoSlotSetting {
  readonly enabled: boolean;
  readonly minutes: number;
  readonly capacity: number;
}

function whole(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

export function checkAutoSlots(setting: AutoSlotSetting): Result<AutoSlotSetting, DomainError> {
  const { sessionMinutesMin, sessionMinutesMax } = SERVICE_OFFER_LIMITS;
  if (!whole(setting.minutes, sessionMinutesMin, sessionMinutesMax)) {
    return err(new DomainError("validation", "slot.minutes_invalid", { field: "minutes" }));
  }
  return whole(setting.capacity, 1, SLOT_CAPACITY_MAX)
    ? ok(setting)
    : err(new DomainError("validation", "slot.capacity_invalid", { field: "capacity" }));
}

export function slotsOverlap(a: SlotTimes, b: SlotTimes): boolean {
  return a.startsAt.getTime() < b.endsAt.getTime() && b.startsAt.getTime() < a.endsAt.getTime();
}

function addDays(date: string, days: number): string {
  const instant = new Date(`${date}T00:00:00Z`).getTime() + days * MS_PER_DAY;
  return new Date(instant).toISOString().slice(0, DATE_LENGTH);
}

/** نوافذ يوم واحد: ساعاته الأسبوعية ثم حضوره الإضافي. غياب اليوم كله يسقطها، وغياب نافذة منه يفحصه القرار. */
function windowsOn(date: string, availability: CoachAvailability): readonly MinuteWindow[] {
  const exceptions = availability.exceptions.filter((exception) => exception.date === date);
  if (exceptions.some(({ kind, window }) => kind === "unavailable" && window === null)) {
    return [];
  }
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return [
    ...availability.hours.filter((hours) => hours.weekday === weekday),
    ...exceptions.flatMap((entry) => (entry.kind === "available" ? [entry.window] : [])),
  ];
}

/** مواعيد متتالية من أول النافذة؛ ما لا يكتمل قبل نهايتها لا يُنشأ. */
function gridOf(dayStart: Date, window: MinuteWindow, minutes: number): SlotTimes[] {
  const count = Math.floor((window.endMinute - window.startMinute) / minutes);
  return Array.from({ length: count }, (_, index) => {
    const from = dayStart.getTime() + (window.startMinute + index * minutes) * MS_PER_MINUTE;
    return { startsAt: new Date(from), endsAt: new Date(from + minutes * MS_PER_MINUTE) };
  });
}

function dayStartOf(date: string): Date {
  const start = parseZonedDateTime(`${date}T00:00`, SERVICE_TIME_ZONE);
  if (!start.ok) {
    throw start.error;
  }
  return start.value;
}

export type AutoSlotRules = Omit<SlotDraftFacts, "startsAt" | "endsAt"> & {
  readonly minutes: number;
};

/**
 * كل المواعيد التي يجب أن تكون مفتوحة من الآن حتى `days` يومًا، بترتيب الوقت. الوردية تُنسب إلى يوم بدايتها، فذيلها
 * بعد منتصف الليل يبقى ولو كان اليوم التالي إجازة، ويُبدأ من أمس لذيل وردية الليلة الجارية.
 */
export function plannedAutoSlots(
  rules: AutoSlotRules,
  now: Date,
  days: number = AUTO_SLOT_DAYS,
): readonly SlotTimes[] {
  const today = clubMoment(now).date;
  const planned: SlotTimes[] = [];
  for (let offset = -1; offset < days; offset += 1) {
    const date = addDays(today, offset);
    const start = dayStartOf(date);
    for (const window of windowsOn(date, rules.availability)) {
      for (const slot of gridOf(start, window, rules.minutes)) {
        const clash = planned.some((other) => slotsOverlap(other, slot));
        if (!clash && decideSlot({ ...rules, ...slot }, now).ok) {
          planned.push(slot);
        }
      }
    }
  }
  return planned.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** هل ما زال هذا الوقت داخل ساعات المدرب واستثناءاته وساعات الخدمة والنادي؟ لا يشترط أن يقع على بداية موعد مخطط. */
export function isInsideHours(rules: AutoSlotRules, slot: SlotTimes, now: Date): boolean {
  const { startsAt, endsAt } = slot;
  return decideSlot({ ...rules, startsAt, endsAt }, now).ok;
}

/** موعد قادم مفتوح للمدرب. */
export interface StandingSlot extends SlotTimes {
  readonly id: string;
  readonly capacity: number;
  readonly bookedCount: number;
  readonly auto: boolean;
  /** طاقته الأصلية وهو مغلق لحجز جديد، أو null. */
  readonly fullCapacity: number | null;
}

export interface AutoSlotDiff {
  readonly create: readonly SlotTimes[];
  /** معرّفات مواعيد تلقائية بلا حجز لم تعد الساعات أو المدة أو الأماكن تشملها. */
  readonly remove: readonly string[];
  /** تلقائية محجوزة خرجت من الساعات: تبقى لمن حجزها ولا تقبل غيره. */
  readonly close: readonly string[];
  /** أُغلقت كذلك ثم عادت داخل الساعات: تعود طاقتها الأصلية. */
  readonly reopen: readonly string[];
}

const keyOf = (slot: SlotTimes): string =>
  `${String(slot.startsAt.getTime())}:${String(slot.endsAt.getTime())}`;

/**
 * الفرق بين المطلوب والقائم. لا يُزال إلا تلقائي بلا حجز، ولا يُنشأ موعد فوق موعد باقٍ (يدوي أو محجوز) ولا فوق وقت
 * في `skips` (ألغاه موظف أو نقله). المحجوز يبقى، وتُغلق مقاعده الشاغرة
 * حين يخرج من الساعات لا حين تتحرك بداياتها، وتعود معها. إعادته على نتيجته فارغة.
 */
export function diffAutoSlots(input: {
  readonly planned: readonly SlotTimes[];
  readonly capacity: number;
  readonly standing: readonly StandingSlot[];
  readonly skips: readonly SlotTimes[];
  /** `isInsideHours` بقواعد المدرب؛ ودائمًا false لمن أُطفئ إعداده أو أُوقف. */
  readonly isInside: (slot: SlotTimes) => boolean;
}): AutoSlotDiff {
  const wanted = new Set(input.planned.map(keyOf));
  const isWanted = (slot: StandingSlot): boolean => wanted.has(keyOf(slot));
  const stays = (slot: StandingSlot): boolean =>
    !slot.auto ||
    slot.bookedCount > 0 ||
    (isWanted(slot) && slot.capacity === input.capacity && slot.fullCapacity === null);
  const taken: readonly SlotTimes[] = [...input.standing.filter(stays), ...input.skips];
  const booked = input.standing.filter((slot) => slot.auto && slot.bookedCount > 0);
  const idsOf = (slots: readonly StandingSlot[]): string[] => slots.map((slot) => slot.id);
  return {
    create: input.planned.filter((slot) => !taken.some((other) => slotsOverlap(other, slot))),
    remove: idsOf(input.standing.filter((slot) => !stays(slot))),
    close: idsOf(booked.filter((slot) => !input.isInside(slot) && slot.fullCapacity === null)),
    reopen: idsOf(booked.filter((slot) => input.isInside(slot) && slot.fullCapacity !== null)),
  };
}
