import type { OnlineGender } from "./profile";

export interface NumericRange {
  readonly min: number;
  readonly max: number;
}

/**
 * PROPOSED — مدى مدخلات المعادلة الغذائية، بانتظار اعتماد أخصائي تغذية (القرار 145).
 *
 * الوزن: الحدود نفسها التي كانت مكتوبة في `GENDER_SPECS` ولا يطبّقها أحد، لم نضع أرقامًا جديدة.
 * الأيام: ما يسمح به الاستبيان (من يوم إلى سبعة).
 * خارج المدى لا رقم إطلاقًا. لا نقص القيمة إلى الحد لأن المشترك سيرى رقمًا ليس له.
 */
export const NUTRITION_WEIGHT_KG: Readonly<Record<OnlineGender, NumericRange>> = {
  male: { min: 50, max: 130 },
  female: { min: 42, max: 115 },
};

export const NUTRITION_TRAINING_DAYS: NumericRange = { min: 1, max: 7 };

export function isWithin(value: number, range: NumericRange): boolean {
  return value >= range.min && value <= range.max;
}
