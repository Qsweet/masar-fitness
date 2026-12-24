import {
  closeDigitalFreeze,
  digitalFreezeEndsAt,
  digitalFreezeState,
  type DigitalFreezeFacts,
} from "@masar/domain";
import { freezeText as t } from "@/i18n/dictionaries/online-freeze-ar";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const SHOWN_UNITS = 2;

const instantFormat = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Asia/Riyadh",
});

function unitText(value: number, unit: "day" | "hour" | "minute"): string {
  return new Intl.NumberFormat("ar-SA-u-nu-latn", {
    style: "unit",
    unit,
    unitDisplay: "long",
  }).format(value);
}

/** لحظة بدء التجميد أو نهايته بتوقيت الرياض. */
export function freezeInstantText(at: Date): string {
  return instantFormat.format(at);
}

/** المدة المضافة إلى نهاية الاشتراك بأكبر وحدتين غير صفريتين: «3 أيام و5 ساعات». */
export function freezeCreditText(creditedMs: number): string {
  const minutes = Math.floor(creditedMs / MS_PER_MINUTE);
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const parts = [
    { value: Math.floor(hours / HOURS_PER_DAY), unit: "day" },
    { value: hours % HOURS_PER_DAY, unit: "hour" },
    { value: minutes % MINUTES_PER_HOUR, unit: "minute" },
  ] as const;
  const shown = parts.filter((part) => part.value > 0).slice(0, SHOWN_UNITS);
  return shown.length === 0
    ? t.underMinute
    : shown.map((part) => unitText(part.value, part.unit)).join(" و");
}

/** سطر الموظفين للقراءة فقط: مجمّد حتى متى، أو كم أُضيف بعد انتهائه. */
export function freezeStaffText(freeze: DigitalFreezeFacts | null, now: Date): string {
  if (freeze === null) return "—";
  const requested = unitText(freeze.requestedDays, "day");
  if (digitalFreezeState(freeze, now) === "active") {
    return `${t.adminActive} ${freezeInstantText(digitalFreezeEndsAt(freeze))} (${requested})`;
  }
  const { creditedMs } = closeDigitalFreeze(freeze, freeze.endedAt ?? now);
  return `${t.adminEnded} ${freezeCreditText(creditedMs)} (${requested})`;
}
