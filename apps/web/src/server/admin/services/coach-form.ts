import type { AdminCoach } from "@masar/db";

/** حقول ملف المدرب. لا جوال ولا راتب ولا هوية: لا حقل لها هنا ولا عمود في القاعدة. */
const NAME_LENGTH = 200;
const CODE_LENGTH = 40;
const TEXT_LENGTH = 4000;

export const COACH_LIMITS = {
  nameAr: NAME_LENGTH,
  nameEn: NAME_LENGTH,
  category: CODE_LENGTH,
  active: CODE_LENGTH,
  photo: CODE_LENGTH,
  certificates: TEXT_LENGTH,
  bioAr: TEXT_LENGTH,
  bioEn: TEXT_LENGTH,
} as const;

export const COACH_ACTIVE = "yes";

/** إعداد المواعيد التلقائية (القرار 189). */
export const AUTO_SLOTS_ON = "yes";
export const AUTO_SLOTS_LIMITS = {
  enabled: CODE_LENGTH,
  minutes: CODE_LENGTH,
  capacity: CODE_LENGTH,
} as const;

export function autoSlotsValues({ autoSlots }: AdminCoach): Record<string, string> {
  return {
    enabled: autoSlots.enabled ? AUTO_SLOTS_ON : "",
    minutes: String(autoSlots.minutes),
    capacity: String(autoSlots.capacity),
  };
}

export function coachValues(coach: AdminCoach): Record<string, string> {
  return {
    nameAr: coach.name.ar,
    nameEn: coach.name.en,
    category: coach.category,
    active: coach.active ? COACH_ACTIVE : "",
    photo: coach.photo?.id ?? "",
    certificates: coach.certificates.join("\n"),
    bioAr: coach.bio.ar,
    bioEn: coach.bio.en,
  };
}
