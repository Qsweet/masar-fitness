import { YallaStartPortalGlyph } from "@/components/ui/yalla-start-portal-glyph";
import { cx } from "@/lib/cx";
import styles from "./yalla-start-link.module.css";

interface YallaStartLinkProps {
  readonly href: string;
  readonly label: string;
  /** بعرض الحاوية (قائمة الهاتف) لا حبةً بين الروابط */
  readonly block: boolean;
}

/** كبسولة «يلا ستارت». تنقل كامل لا `<Link>`: قد تكون على مضيف آخر، ولوثيقتها ترويسات تخصها (الكاميرا). */
export function YallaStartLink({ href, label, block }: YallaStartLinkProps) {
  return (
    <a href={href} className={cx(styles.portal, block && styles.block)}>
      <span className={styles.icon} aria-hidden="true">
        <YallaStartPortalGlyph className={styles.glyph} />
      </span>
      <span className={styles.label}>{label}</span>
      <span className={styles.pulse} aria-hidden="true" />
    </a>
  );
}
