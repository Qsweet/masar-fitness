/** قواعد شاشات المدربين والمواعيد في اللوحة (القرار 179): ملف المدرب، والتكرار الأسبوعي، وأسباب الإلغاء. */
import { IssueList, singleLine, type Validated } from "../field-input";
import { sanitizeFreeText } from "../free-text";
import { err, ok } from "../result";
import { MINUTES_PER_DAY } from "./club-time";

/** حدود إدخال تقنية تطابق قيود `service_coaches`. */
export const COACH_PROFILE_LIMITS = {
  bioMax: 400,
  certificatesMax: 12,
  certificateMax: 120,
} as const;

export interface CoachProfile {
  readonly photoAssetId: string | null;
  readonly bio: { readonly ar: string; readonly en: string };
  readonly certificates: readonly string[];
}

export interface CoachProfileInput {
  readonly photoAssetId: string | null;
  readonly bioAr: string;
  readonly bioEn: string;
  /** شهادة في كل سطر. */
  readonly certificates: string;
}

/** نبذة قصيرة وشهادات، سطر لكل شهادة؛ السطور الفارغة تُهمل. */
export function validateCoachProfile(input: CoachProfileInput): Validated<CoachProfile> {
  const issues = new IssueList();
  const bio = { ar: singleLine(input.bioAr), en: singleLine(input.bioEn) };
  for (const [field, value] of [
    ["bioAr", bio.ar],
    ["bioEn", bio.en],
  ] as const) {
    if (value.length > COACH_PROFILE_LIMITS.bioMax) {
      issues.add(field, "coach.bio_too_long");
    }
  }
  const certificates = sanitizeFreeText(input.certificates)
    .split("\n")
    .map(singleLine)
    .filter((line) => line !== "");
  if (certificates.length > COACH_PROFILE_LIMITS.certificatesMax) {
    issues.add("certificates", "coach.too_many_certificates");
  }
  if (certificates.some((line) => line.length > COACH_PROFILE_LIMITS.certificateMax)) {
    issues.add("certificates", "coach.certificate_too_long");
  }
  return issues.empty
    ? ok({ photoAssetId: input.photoAssetId, bio, certificates })
    : err(issues.all);
}

/** أسباب إلغاء النادي لموعد: قائمة مغلقة، بلا نص حر قد يحمل بيانات عميل. */
export const SLOT_CANCEL_REASONS = [
  "coach_unavailable",
  "facility_closed",
  "schedule_change",
] as const;
export type SlotCancelReason = (typeof SLOT_CANCEL_REASONS)[number];

export function isSlotCancelReason(value: unknown): value is SlotCancelReason {
  return SLOT_CANCEL_REASONS.some((reason) => reason === value);
}

/** أقصى عدد أسابيع في إضافة واحدة: نصف سنة. حد تقني. */
export const SLOT_REPEAT_WEEKS_MAX = 26;
const DAYS_PER_WEEK = 7;
const MS_PER_MINUTE = 60_000;
const MS_PER_WEEK = DAYS_PER_WEEK * MINUTES_PER_DAY * MS_PER_MINUTE;

export interface SlotTimes {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** الموعد نفسه كل أسبوع. السعودية بلا توقيت صيفي، فالساعة ثابتة على ساعة النادي. */
export function weeklySlots(first: SlotTimes, weeks: number): readonly SlotTimes[] {
  return Array.from({ length: weeks }, (_, week) => ({
    startsAt: new Date(first.startsAt.getTime() + week * MS_PER_WEEK),
    endsAt: new Date(first.endsAt.getTime() + week * MS_PER_WEEK),
  }));
}

const SKIPPABLE = ["slot.outside_venue_hours", "slot.outside_availability", "slot.coach_overlap"];

/** أسبوع لاحق يصطدم بإجازة أو إغلاق أو موعد آخر يُتخطى ويُبلَّغ عنه؛ غير ذلك يرفض الإضافة كلها. */
export function isSkippableRepeat(reason: string): boolean {
  return SKIPPABLE.includes(reason);
}
