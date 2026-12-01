import { revealProps } from "@/components/motion/reveal-props";
import { BidiText } from "@/components/ui/bidi-text";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { HIGHLIGHTS_ID } from "./hero/hero";
import { HighlightKineticIcon, type HighlightIconId } from "./highlight-icons";
import styles from "./highlights.module.css";

/** أيقونة كل ميزة بترتيب القاموس (highlights.items). */
const ICONS: readonly HighlightIconId[] = [
  "equipment",
  "coaches",
  "facilities",
  "classes",
  "location",
];

/** صف المزايا الخمس تحت الواجهة: ميداليات داكنة بأيقونات ثنائية الطبقة وحركة هندسية راقية. */
export function Highlights({ dictionary }: { readonly dictionary: Dictionary }) {
  const { highlights } = dictionary;
  return (
    <section id={HIGHLIGHTS_ID} className={styles.band} aria-labelledby="highlights-title">
      <h2 id="highlights-title" className="sr-only">
        {highlights.title}
      </h2>
      <ul className={cx("container", styles.list)} {...revealProps("stagger")}>
        {highlights.items.map((item, index) => (
          <li key={item.title} className={styles.item}>
            <span className={styles.medallion} aria-hidden="true">
              <HighlightKineticIcon id={ICONS[index] ?? "equipment"} />
            </span>
            <span className={styles.copy}>
              <strong className={styles.title}>{item.title}</strong>
              <span className={styles.line}>
                <BidiText text={item.line} />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
