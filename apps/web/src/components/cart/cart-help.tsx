import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import styles from "./cart.module.css";

/** سطر مساعدة واتساب برسالة جاهزة بلا أي بيانات للعميل (رابط wa.me عادي، بلا سكربت طرف ثالث). */
export function CartHelp({
  labels,
  href,
}: {
  readonly labels: Dictionary["cart"];
  /** رابط واتساب النادي برسالة المساعدة (الرقم من إعداد التواصل). */
  readonly href: string;
}) {
  return (
    <a href={href} rel="noopener noreferrer" className={styles.help}>
      <Icon name="whatsapp" />
      {labels.help}
    </a>
  );
}
