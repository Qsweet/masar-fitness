import { DomainError } from "../errors";
import { err, ok, type Result } from "../result";

/**
 * أقل طول لرمز بوابة شريك **جديد** (EA-009: «8 خانات على الأقل»). مقترح ينتظر اعتماد المالك. الرموز
 * القائمة الأقصر تبقى تعمل وتُعلَّم في اللوحة ليغيّرها المدير.
 */
export const PARTNER_PIN_MIN_LENGTH = 8;
/** أقصى طول يُقبل، عند الإنشاء وعند الدخول: يمنع تجزئة مدخل ضخم. */
export const PARTNER_PIN_MAX_LENGTH = 64;

/** عمر جلسة بوابة الشريك بالثواني: 12 ساعة (وردية عمل). */
export const PARTNER_SESSION_MAX_AGE_SECONDS = 43_200;

/** يوحّد الرمز كما كُتب: المسافات حوله لا تدخل فيه (كما كانت البصمة القديمة تُحسب). */
export function normalizePartnerPin(raw: string): string {
  return raw.trim();
}

/** هل الرمز أقصر من الحد الأدنى الحالي؟ لتعليم الرموز القائمة، لا لرفضها. */
export function isShortPartnerPin(pin: string): boolean {
  return pin.length < PARTNER_PIN_MIN_LENGTH;
}

/** وحدة مكررة: 11111111 و12121212 و12341234. */
const REPEATED_UNIT = /^(?<unit>.+?)\k<unit>+$/u;

/** تتابع كامل صعودًا أو نزولًا: 12345678 و87654321 و34567890 وabcdefgh. */
function isSequence(pin: string): boolean {
  const steps = new Set<number>();
  for (let index = 1; index < pin.length; index += 1) {
    const [before = "", after = ""] = [pin[index - 1], pin[index]];
    const wraps = before + after === "90" || before + after === "09";
    const step = after.charCodeAt(0) - before.charCodeAt(0);
    steps.add(wraps ? -Math.sign(step) : step);
  }
  return steps.size === 1 && (steps.has(1) || steps.has(-1));
}

/** رمز جديد من اللوحة: يُرفض القصير والطويل والمكرر والمتتابع. لا يُستدعى عند الدخول. */
export function parseNewPartnerPin(raw: string): Result<string, DomainError> {
  const pin = normalizePartnerPin(raw);
  if (isShortPartnerPin(pin)) {
    return err(new DomainError("validation", "partner.pin_too_short"));
  }
  if (pin.length > PARTNER_PIN_MAX_LENGTH) {
    return err(new DomainError("validation", "partner.pin_too_long"));
  }
  if (REPEATED_UNIT.test(pin) || isSequence(pin)) {
    return err(new DomainError("validation", "partner.pin_too_simple"));
  }
  return ok(pin);
}
