import { revealProps } from "@/components/motion/reveal-props";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon, IconTile } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import styles from "./friends-offer.module.css";

/**
 * عرض الأصدقاء تحت بطاقات الأسعار: يظهر حين يفعّله المالك من اللوحة (`home.sections.friendsOffer`)، بلا
 * سعر ولا شروط في الصفحة (لم يؤكدها المالك بعد)، والطلب عبر واتساب.
 */
export function FriendsOffer({
  dictionary,
  href,
}: {
  readonly dictionary: Dictionary;
  readonly href: string;
}) {
  const { friends } = dictionary;
  return (
    <aside
      id="friends"
      className={styles.offer}
      aria-labelledby="friends-title"
      {...revealProps("fade-up")}
    >
      <IconTile name="users" className={styles.tile} />
      <div className={styles.text}>
        <p className="eyebrow">{friends.eyebrow}</p>
        <h3 id="friends-title" className={styles.title}>
          {friends.title}
        </h3>
        <p className={styles.note}>{friends.lead}</p>
      </div>
      <div className={styles.buy}>
        <ButtonLink href={href} variant="outline" external>
          <Icon name="chat" />
          {friends.action}
        </ButtonLink>
      </div>
    </aside>
  );
}
