/**
 * قراءة سطر أمر إدخال المدربين (القرار 189): كل خطأ رسالته بالعربية وتقول أي مدرب. لا اسم مدرب في المستودع:
 * الأسماء من سطر الأوامر وحده.
 */
import {
  AUTO_SLOT_DAYS,
  isServiceCategory,
  singleLine,
  toAsciiDigits,
  type MinuteWindow,
  type ServiceCategory,
  type WeeklyWindow,
} from "@masar/domain";

const NAME_MIN = 2;
const NAME_MAX = 80;
const PARTS = 3;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
/** بترتيب أيام القاعدة: 0 = الأحد. */
export const WEEKDAY_CODES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const NO_DAYS_OFF = "none";

export const IMPORT_SESSION_MINUTES = 60;
export const IMPORT_SEATS = 1;
/** تُعرض في الخطة: كم يومًا تبقى المواعيد مفتوحة. */
export const IMPORT_DAYS_AHEAD = AUTO_SLOT_DAYS;

export interface CoachLine {
  readonly name: { readonly ar: string; readonly en: string };
  /** الوردية كما كُتبت، للعرض. */
  readonly shift: string;
  readonly windows: readonly WeeklyWindow[];
}

export interface CoachImportArgs {
  readonly category: ServiceCategory;
  readonly coaches: readonly CoachLine[];
}

export type ParsedCoachArgs =
  | { readonly ok: true; readonly value: CoachImportArgs }
  | { readonly ok: false; readonly errors: readonly string[] };

function minuteOf(text: string | undefined): number | null {
  const match = TIME.exec(toAsciiDigits((text ?? "").trim()));
  return match === null ? null : Number(match[1]) * MINUTES_PER_HOUR + Number(match[2]);
}

/** وردية «16:00-01:00»: النهاية الأصغر من البداية بعد منتصف الليل. */
function shiftOf(text: string): MinuteWindow | null {
  const [from, to, extra] = text.split("-");
  const startMinute = minuteOf(from);
  const end = minuteOf(to);
  if (startMinute === null || end === null || extra !== undefined || startMinute === end) {
    return null;
  }
  return { startMinute, endMinute: end > startMinute ? end : end + MINUTES_PER_DAY };
}

function parseDaysOff(raw: string | undefined): readonly number[] | string {
  if (raw === undefined) {
    return `أيام الإجازة مطلوبة: --days-off fri، أو أكثر من يوم بفاصلة، أو --days-off ${NO_DAYS_OFF} لمن لا إجازة له.`;
  }
  if (raw === NO_DAYS_OFF) {
    return [];
  }
  const days = raw.split(",").map((code) => WEEKDAY_CODES.findIndex((day) => day === code.trim()));
  if (days.some((day) => day === -1)) {
    return `يوم إجازة غير معروف في «${raw}». الأيام: ${WEEKDAY_CODES.join("، ")}.`;
  }
  return new Set(days).size === WEEKDAY_CODES.length ? "كل الأيام إجازة، فلا مواعيد." : days;
}

function parseCoach(raw: string, daysOff: readonly number[]): CoachLine | string {
  const parts = raw.split("|").map(singleLine);
  const [ar = "", en = "", shift = ""] = parts;
  if (parts.length !== PARTS) {
    return `«${raw}»: اكتب ثلاثة أجزاء بينها | : الاسم بالعربية، ثم بالإنجليزية، ثم الدوام مثل 08:00-17:00.`;
  }
  if ([ar, en].some((name) => name.length < NAME_MIN || name.length > NAME_MAX)) {
    return `«${raw}»: الاسم باللغتين من حرفين إلى 80 حرفًا.`;
  }
  const window = shiftOf(shift);
  if (window === null) {
    return `«${raw}»: الدوام غير مفهوم. مثال: 08:00-17:00، أو 16:00-01:00 لما ينتهي بعد منتصف الليل.`;
  }
  if (window.endMinute - window.startMinute < IMPORT_SESSION_MINUTES) {
    return `«${raw}»: الدوام أقصر من حصة واحدة (${String(IMPORT_SESSION_MINUTES)} دقيقة).`;
  }
  const windows = WEEKDAY_CODES.flatMap((_, weekday) =>
    daysOff.includes(weekday) ? [] : [{ weekday, ...window }],
  );
  return { name: { ar, en }, shift, windows };
}

function duplicates(coaches: readonly CoachLine[]): string[] {
  const names = coaches.flatMap(({ name }) => [name.ar, name.en.toLowerCase()]);
  return [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
}

export function parseCoachArgs(raw: {
  readonly coaches: readonly string[];
  readonly category: string | undefined;
  readonly daysOff: string | undefined;
}): ParsedCoachArgs {
  const errors: string[] = [];
  const category = (raw.category ?? "").replaceAll("-", "_");
  if (!isServiceCategory(category)) {
    errors.push("الخدمة مطلوبة: --category personal-training أو swimming أو rehab.");
  }
  if (raw.coaches.length === 0) {
    errors.push('لا مدرب في الأمر: --coach "الاسم بالعربية|English name|08:00-17:00".');
  }
  const daysOff = parseDaysOff(raw.daysOff);
  if (typeof daysOff === "string") {
    errors.push(daysOff);
  }
  const coaches: CoachLine[] = [];
  for (const line of raw.coaches) {
    const coach = parseCoach(line, typeof daysOff === "string" ? [] : daysOff);
    if (typeof coach === "string") {
      errors.push(coach);
    } else {
      coaches.push(coach);
    }
  }
  errors.push(...duplicates(coaches).map((name) => `الاسم «${name}» مكرر في الأمر.`));
  return errors.length > 0 || !isServiceCategory(category)
    ? { ok: false, errors }
    : { ok: true, value: { category, coaches } };
}
