import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import styles from "./chat-button.module.css";

/**
 * زر محادثة عائم بأخضر واتساب في زاوية النهاية: يفتح واتساب النادي برسالة جاهزة.
 * على الهاتف يطفو فوق شريط التبويب (ولا واتساب في الشريط، القرار 154)، وعلى اللوح يعلو شريط الشراء.
 */
export function ChatButton({
  label,
  href,
  phoneBar,
  tabs,
}: {
  readonly label: string;
  readonly href: string;
  /** شريط الهاتف في الصفحة: شريط الشراء، أو شريط الاختصارات، أو لا شريط */
  readonly phoneBar: "plans" | "quick" | "none";
  /** أسفل الهاتف شريط ثابت (التبويب أو إجمالي السلة): الزر العائم يرتفع فوقه */
  readonly tabs: boolean;
}) {
  return (
    <a
      href={href}
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={cx(styles.chat, tabs && styles.besideBar, styles[phoneBar])}
    >
      <Icon name="whatsapp" />
    </a>
  );
}
