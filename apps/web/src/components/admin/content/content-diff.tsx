import type { ContentChange, SettingChange, SliderChange } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { SettingsDiff } from "../settings/settings-diff";
import { SliderDiff } from "../slider/slider-diff";
import { DiffList } from "./diff-list";

/** الفرق كاملًا: النصوص مجمّعة بالمساحة، ثم الشريط تحت الواجهة، ثم الإعدادات المنظَّمة. */
export function ContentDiff({
  changes,
  sliderChanges,
  settingChanges,
  dictionary,
}: {
  readonly changes: readonly ContentChange[];
  readonly sliderChanges: readonly SliderChange[];
  readonly settingChanges: readonly SettingChange[];
  readonly dictionary: AdminDictionary;
}) {
  return (
    <>
      {changes.length === 0 ? null : <DiffList changes={changes} text={dictionary.content} />}
      {sliderChanges.length === 0 ? null : (
        <SliderDiff
          changes={sliderChanges}
          text={dictionary.slider}
          separator={dictionary.content.listSeparator}
        />
      )}
      {settingChanges.length === 0 ? null : (
        <SettingsDiff changes={settingChanges} dictionary={dictionary} />
      )}
    </>
  );
}
