import { isSettingId } from "@masar/domain";
import type { AdminDictionary } from "./index";
import type { SettingText } from "./settings-ar";

/** نص إعداد بمعرّفه (عنوانه وتسميات حقوله)، أو undefined لمعرّف غير معروف. */
export function settingText(dictionary: AdminDictionary, id: string): SettingText | undefined {
  return isSettingId(id) ? dictionary.settings.items[id] : undefined;
}
