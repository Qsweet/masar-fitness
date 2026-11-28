import { BOOL_ON, LIST_COUNT_KEY, type SettingChange, type SettingId } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import contentStyles from "../content/content.module.css";
import { DiffRow } from "../ui/diff-row";
import { fieldLabel } from "./labels";
import styles from "./settings.module.css";

interface SettingsDiffProps {
  readonly changes: readonly SettingChange[];
  readonly dictionary: AdminDictionary;
}

type DiffText = AdminDictionary["content"]["diff"];

/** قيمة ورقة كما تُقرأ: المنطقي «مفعَّل/مطفأ» والفارغ «(فارغ)». */
function shown(field: string, value: string, text: DiffText): string {
  const other = field.endsWith(`.${LIST_COUNT_KEY}`);
  if (value === BOOL_ON && !other) {
    return text.on;
  }
  return value === "" ? text.empty : value;
}

/** اتجاه القيمة من لاحقة حقلها: الإنجليزي والحقول التقنية من اليسار. */
function direction(field: string): "rtl" | "ltr" {
  return field.endsWith(".ar") ? "rtl" : "ltr";
}

/** فرق الإعدادات المنظَّمة مجمّعًا بالإعداد: لكل حقل تغيّر قيمته قبل وبعد. */
export function SettingsDiff({ changes, dictionary }: SettingsDiffProps) {
  const text = dictionary.content.diff;
  const ids = [...new Set(changes.map((change) => change.id))];
  const items: Readonly<Record<SettingId, AdminDictionary["settings"]["items"][SettingId]>> =
    dictionary.settings.items;
  return (
    <div className={contentStyles.diff} data-testid="settings-diff">
      {ids.map((id) => (
        <section key={id} className={contentStyles.diffGroup}>
          <h3 className={contentStyles.diffTitle}>
            {text.settings}: {items[id].title}
          </h3>
          <ul className={contentStyles.entries}>
            {changes
              .filter((change) => change.id === id)
              .map((change) => (
                <DiffRow
                  key={change.field}
                  head={
                    <>
                      <span>{fieldLabel(items[id], change.field)}</span>
                      <bdi className={styles.diffField}>{change.field}</bdi>
                    </>
                  }
                  beforeLabel={text.before}
                  afterLabel={text.after}
                  before={shown(change.field, change.before, text)}
                  after={shown(change.field, change.after, text)}
                  dir={direction(change.field)}
                  lang={change.field.endsWith(".en") ? "en" : "ar"}
                />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
