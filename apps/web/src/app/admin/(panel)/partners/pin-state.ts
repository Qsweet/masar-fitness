import type { PartnerPinState } from "@masar/db";

const PIN_STATE_TEXT: Record<PartnerPinState, string> = {
  none: "بلا رمز بوابة",
  legacy: "بوابة الشريك مفعّلة برمز قديم لم يُفحص طوله بعد: يُفضَّل تغييره",
  short: "بوابة الشريك مفعّلة برمز قصير: غيّره",
  strong: "بوابة الشريك مفعّلة (PIN)",
};

/** حالة رمز الشريك كما تظهر للمدير. */
export function pinStateText(state: PartnerPinState): string {
  return PIN_STATE_TEXT[state];
}
