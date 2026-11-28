import { labelPath } from "@masar/domain";
import type { SettingText } from "@/i18n/admin/settings-ar";

/**
 * تسمية حقل من قاموس الإعداد: بمساره بلا فهارس (`specials.gym.satThu.opens`)، ثم بأقصر لاحقة له لها
 * تسمية (`satThu.opens` ثم `opens`)، فالحقول المتكررة (يفتح، يغلق) تُسمّى مرة.
 */
const TRAILERS: readonly string[] = ["ar", "en", "n"];

function suffixLookup(map: Readonly<Record<string, string>>, field: string): string | undefined {
  const all = labelPath(field).split(".");
  // لاحقة اللغة وعدّاد القائمة ليستا حقلًا: التسمية لما قبلهما
  const segments = TRAILERS.includes(all.at(-1) ?? "") && all.length > 1 ? all.slice(0, -1) : all;
  for (let start = 0; start < segments.length; start += 1) {
    const key = segments.slice(start).join(".");
    if (Object.hasOwn(map, key)) {
      return map[key];
    }
  }
  return undefined;
}

export function fieldLabel(text: SettingText, field: string): string {
  return suffixLookup(text.fields, field) ?? field;
}

export function fieldHint(text: SettingText, field: string): string | undefined {
  return suffixLookup(text.hints, field);
}

/** تسمية خيار قائمة مغلقة، أو قيمته حين لا تسمية. */
export function optionLabel(text: SettingText, field: string, value: string): string {
  const name = labelPath(field).split(".").at(-1) ?? "";
  const options = Object.hasOwn(text.options, name) ? text.options[name] : undefined;
  return options !== undefined && Object.hasOwn(options, value) ? (options[value] ?? value) : value;
}

export function fieldId(name: string): string {
  return `f-${name.replaceAll(".", "-")}`;
}
