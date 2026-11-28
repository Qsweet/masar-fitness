import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import { Icon, type IconName } from "@/components/ui/icon";
import { localizedText } from "@/content/site/club-links";
import type { Locale } from "@/i18n/locales";
import styles from "./facility-list.module.css";

export interface FacilityEntry {
  readonly icon: IconName;
  readonly name: string;
  readonly detail: string;
}

/** المرافق الظاهرة غير المعلَّقة من إعداد `home.facilities`، بلغة الزائر. */
export function facilityEntries(
  setting: SettingValues["home.facilities"],
  locale: Locale,
): FacilityEntry[] {
  return setting.items
    .filter((item) => item.visible && !item.pending)
    .map((item) => ({
      icon: item.icon,
      name: localizedText(item.name, locale),
      detail: localizedText(item.detail, locale),
    }));
}

/**
 * قائمة المرافق المختصرة (ساونا، غرفة بخار، مسبح…): بنود يديرها المالك من اللوحة، المؤكد منها وحده.
 * تُرسم تحت بطاقات المرافق في الرئيسية وفي صفحة الموقع؛ ولا تُرسم فارغة.
 */
export function FacilityList({
  title,
  entries,
}: {
  readonly title: string;
  readonly entries: readonly FacilityEntry[];
}) {
  if (entries.length === 0) {
    return null;
  }
  return (
    <div className={styles.block} data-testid="facility-list">
      <h3 className={styles.title}>{title}</h3>
      <ul className={styles.list} {...revealProps("stagger")}>
        {entries.map((entry) => (
          <li key={entry.name} className={styles.item}>
            <Icon name={entry.icon} />
            <span>
              <strong>{entry.name}</strong>
              {entry.detail === "" ? null : <span className={styles.detail}>{entry.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
