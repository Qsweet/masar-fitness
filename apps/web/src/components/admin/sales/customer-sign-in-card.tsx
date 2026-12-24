import { Badge, buttonClass, Card } from "@/components/admin/ui/kit";
import type { AdminDictionary } from "@/i18n/admin";
import { unlockCustomerSignInAction } from "@/server/admin/actions/sales-customers";
import styles from "./sales.module.css";

interface CustomerSignInCardProps {
  readonly customerId: string;
  readonly locked: boolean;
  readonly canUnlock: boolean;
  readonly text: AdminDictionary["sales"]["customers"]["detail"]["signIn"];
}

/** حالة حد محاولات دخول العميل، وفكّه لمن يملك الصلاحية. */
export function CustomerSignInCard({
  customerId,
  locked,
  canUnlock,
  text,
}: CustomerSignInCardProps) {
  return (
    <Card title={text.title}>
      <div className={styles.stack}>
        <Badge tone={locked ? "warning" : "neutral"}>{locked ? text.locked : text.open}</Badge>
        <p className={styles.note}>{locked ? text.lockedLead : text.openLead}</p>
        {locked && canUnlock ? (
          <form action={unlockCustomerSignInAction}>
            <input type="hidden" name="customerId" value={customerId} />
            <button type="submit" className={buttonClass({ size: "small" })}>
              {text.unlock}
            </button>
          </form>
        ) : null}
      </div>
    </Card>
  );
}
