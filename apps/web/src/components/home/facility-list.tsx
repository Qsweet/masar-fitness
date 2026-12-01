import { revealProps } from "@/components/motion/reveal-props";
import type { SettingValues } from "@masar/domain";
import type { IconName } from "@/components/ui/icon";
import { localizedText } from "@/content/site/club-links";
import type { Locale } from "@/i18n/locales";
import { FacilityKineticIcon } from "./facility-icons";
import styles from "./facility-list.module.css";

export interface FacilityEntry {
  readonly icon: IconName;
  readonly name: string;
  readonly detail: string;
}

const INDEX_PAD_WIDTH = 2;

function formatIndex(index: number): string {
  return String(index + 1).padStart(INDEX_PAD_WIDTH, "0");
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
 * قائمة المرافق المختصرة (ساونا، غرفة بخار، مسبح…): شبكة معمارية متماثلة 3×2 ببطاقات داكنة فاخرة
 * وميداليات أيقونات حركية ثنائية الطبقة متناغمة مع هوية النادي.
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
      <div className={styles.head}>
        <h3 className={styles.title}>
          <span className={styles.titleDot} aria-hidden="true" />
          {title}
        </h3>
        <span className={styles.headRule} aria-hidden="true" />
      </div>
      <ul className={styles.list} {...revealProps("stagger")}>
        {entries.map((entry, index) => (
          <li key={entry.name} className={styles.item}>
            <span className={styles.medallion} aria-hidden="true">
              <FacilityKineticIcon name={entry.icon} />
            </span>
            <span className={styles.copy}>
              <strong className={styles.name}>{entry.name}</strong>
              {entry.detail === "" ? null : <span className={styles.detail}>{entry.detail}</span>}
            </span>
            <span className={styles.indexTag} aria-hidden="true">
              {formatIndex(index)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
